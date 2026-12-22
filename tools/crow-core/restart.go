package main

// A core restart waits for the butler turn, the supervisor turn and any landing (item_542). The wait
// lives in core: the butler asks for restarts from its own turn, so a command that waited for that
// turn would never return.

import (
	"bytes"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"log"
	"net/http"
	"os"
	"os/exec"
	"strconv"
	"strings"
	"sync"
	"sync/atomic"
	"syscall"
	"time"

	"crow-core/internal/api"
	"crow-core/internal/butler"
	"crow-core/internal/config"
	"crow-core/internal/land"
	"crow-core/internal/supervisor"
)

// restarter restarts the unit this core runs as.
type restarter struct {
	butler, sup *butler.Manager // nil when off
	ctl         *supervisor.Controller
	own         func() error // refuses when this core is not the unit
	fire        func() error // starts the restart and returns
	poll        time.Duration

	mu      sync.Mutex
	waiting bool
	gen     int         // the current wait: a waiter of an older one ends without a restart
	fired   atomic.Bool // the restart is under way: the stop waits for nothing more
}

func newRestarter(b, sup *butler.Manager, ctl *supervisor.Controller) *restarter {
	return &restarter{butler: b, sup: sup, ctl: ctl, own: ownUnit, fire: fireRestart, poll: 500 * time.Millisecond}
}

// ownUnit refuses a restart asked of a core that runs outside the unit: the unit is another process.
func ownUnit() error {
	pid, err := unitPID()
	if err != nil {
		return err
	}
	if pid != os.Getpid() {
		return fmt.Errorf("this core (pid %d) does not run as %s", os.Getpid(), unitName)
	}
	return nil
}

func unitPID() (int, error) {
	out, err := exec.Command("systemctl", "--user", "show", unitName, "-p", "MainPID", "--value").Output()
	if err != nil {
		return 0, fmt.Errorf("systemctl show %s: %w", unitName, err)
	}
	return strconv.Atoi(strings.TrimSpace(string(out)))
}

func fireRestart() error {
	out, err := exec.Command("systemctl", "--user", "--no-block", "restart", unitName).CombinedOutput()
	if err != nil {
		return fmt.Errorf("systemctl restart: %w: %s", err, strings.TrimSpace(string(out)))
	}
	return nil
}

// Work names what a restart would cut now.
func (r *restarter) Work() []string {
	var out []string
	for _, m := range []*butler.Manager{r.butler, r.sup} {
		if m != nil {
			out = append(out, m.Work()...)
		}
	}
	return append(out, land.Work()...)
}

// Ask restarts core at once with now, else once nothing runs. A second ask joins the first. It
// returns the work it cuts or waits for, and whether it waits.
func (r *restarter) Ask(now bool) (work []string, waiting bool, err error) {
	if err := r.own(); err != nil {
		return nil, false, err
	}
	r.mu.Lock()
	defer r.mu.Unlock()
	if now {
		work = r.Work()
		log.Printf("restart now, cuts: %s", orNone(strings.Join(work, "; ")))
		return work, false, r.start()
	}
	if r.waiting || r.fired.Load() {
		return r.Work(), r.waiting, nil
	}
	land.Hold(true) // no new landing and no new supervisor work: the wait ends
	if r.ctl != nil {
		r.ctl.Hold(true)
	}
	if r.quiet() {
		return nil, false, r.start()
	}
	work = r.Work() // read under the holds: nothing joins it but the butler's own work
	r.waiting = true
	r.gen++
	log.Printf("restart waits for: %s", orNone(strings.Join(work, "; ")))
	go r.wait(r.gen)
	return work, true, nil
}

// wait restarts core once nothing runs, unless wait gen ended before.
func (r *restarter) wait(gen int) {
	for {
		time.Sleep(r.poll)
		r.mu.Lock()
		if !r.waiting || r.gen != gen {
			r.mu.Unlock()
			return
		}
		if r.quiet() {
			if err := r.start(); err != nil {
				log.Printf("restart: %v", err)
			}
			r.mu.Unlock()
			return
		}
		r.mu.Unlock()
	}
}

// quiet reports that nothing runs, and then no turn can start either. r.mu is held.
// It looks before it holds: each Release sends the queued messages again, and a poll must not.
func (r *restarter) quiet() bool {
	if len(r.Work()) > 0 {
		return false
	}
	if r.sup != nil && !r.sup.TryHold() {
		return false
	}
	if r.butler != nil && !r.butler.TryHold() {
		if r.sup != nil { // a turn started since the look
			r.sup.Release()
		}
		return false
	}
	return true
}

// start fires the restart and ends any wait. When it fails, work goes on as before and nothing
// restarts later: the owner asks again. r.mu is held.
func (r *restarter) start() error {
	r.waiting = false
	r.fired.Store(true)
	err := r.fire()
	if err == nil {
		log.Printf("restarting")
		return nil
	}
	r.fired.Store(false)
	r.lift()
	return err
}

// lift lets work start again. r.mu is held.
func (r *restarter) lift() {
	land.Hold(false)
	if r.ctl != nil {
		r.ctl.Hold(false)
	}
	for _, m := range []*butler.Manager{r.butler, r.sup} {
		if m != nil {
			m.Release()
		}
	}
}

// restartCore asks the running core to restart and says what it waits for or cuts. A core that is
// down is started by systemd directly.
func restartCore(cfg config.Config, now bool, stdout io.Writer) error {
	return restartWith(newCoreClient(cfg.Serve.Socket).http, now, stdout,
		func() error { return systemctl(stdout, "restart", unitName) }, unitPID)
}

func restartWith(h *http.Client, now bool, stdout io.Writer, direct func() error, pid func() (int, error)) error {
	call := func(method string, body []byte) (rep api.RestartReply, code int, err error) {
		req, err := http.NewRequest(method, "http://core/api/restart", bytes.NewReader(body))
		if err != nil {
			return rep, 0, err
		}
		req.Header.Set(api.CSRFHeader, "1")
		res, err := h.Do(req)
		if err != nil {
			return rep, 0, err
		}
		defer res.Body.Close()
		b, err := io.ReadAll(res.Body)
		if err != nil {
			return rep, 0, err
		}
		if res.StatusCode >= 300 {
			return rep, res.StatusCode, fmt.Errorf("core answered %d: %s", res.StatusCode, strings.TrimSpace(string(b)))
		}
		return rep, res.StatusCode, json.Unmarshal(b, &rep)
	}
	rep, code, err := call("GET", nil)
	switch {
	case errors.Is(err, os.ErrNotExist) || errors.Is(err, syscall.ECONNREFUSED): // no core on the socket
		return direct()
	case code == http.StatusNotFound && now:
		fmt.Fprintln(stdout, "the running core is older than this command and cannot name its work: restart now may cut a turn or a landing")
		return direct()
	case code == http.StatusNotFound:
		return errors.New("the running core is older than this command and cannot wait for its work: check that no turn or landing runs, then `crow core restart now`")
	case err != nil:
		return err
	}
	if now { // before the restart: it can cut this command too
		if len(rep.Work) == 0 {
			fmt.Fprintln(stdout, "restart now: nothing runs, it cuts nothing")
		} else {
			printWork(stdout, "restart now cuts:", rep.Work)
		}
	}
	body, _ := json.Marshal(map[string]bool{"now": now})
	old := rep.PID
	if rep, _, err = call("POST", body); err != nil {
		return err
	}
	if rep.Waiting {
		if len(rep.Work) == 0 {
			fmt.Fprintln(stdout, "core restarts by itself in a moment: its work just ended")
		} else {
			printWork(stdout, "core restarts by itself once this ends:", rep.Work)
		}
		fmt.Fprintln(stdout, "`crow core restart now` does not wait")
		return nil
	}
	for end := time.Now().Add(30 * time.Second); time.Now().Before(end); time.Sleep(200 * time.Millisecond) {
		if p, err := pid(); err == nil && p != 0 && p != old {
			fmt.Fprintln(stdout, "core restarted")
			return nil
		}
	}
	return errors.New("core took the restart but no new process is up after 30 s: see `crow core status`")
}

func printWork(w io.Writer, head string, work []string) {
	fmt.Fprintln(w, head)
	for _, l := range work {
		fmt.Fprintln(w, "  "+l)
	}
}
