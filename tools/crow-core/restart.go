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

// restartWait is how long a restart waits. Past it the wait is given up: it keeps every landing and
// supervisor turn out, and a background command can run for ever.
const restartWait = 15 * time.Minute

// restarter restarts the unit this core runs as.
type restarter struct {
	butler, sup *butler.Manager // nil when off
	ctl         *supervisor.Controller
	own         func() error // refuses when this core is not the unit
	fire        func() error // starts the restart and returns
	poll, max   time.Duration

	mu      sync.Mutex
	waiting bool
	gen     int         // the current wait: a waiter of an older one ends without a restart
	gaveUp  string      // why the last wait ended without a restart, "" after a new ask
	fired   atomic.Bool // the restart is under way: the stop waits for nothing more
}

func newRestarter(b, sup *butler.Manager, ctl *supervisor.Controller) *restarter {
	return &restarter{butler: b, sup: sup, ctl: ctl, own: ownUnit, fire: fireRestart, poll: 500 * time.Millisecond, max: restartWait}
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
	return append(append(out, land.Work()...), launching.work()...)
}

// Status reports whether a restart waits, and why the last wait was given up.
func (r *restarter) Status() (waiting bool, gaveUp string) {
	r.mu.Lock()
	defer r.mu.Unlock()
	return r.waiting, r.gaveUp
}

// Stop ends the wait because core stops: no restart and no lifted hold comes in the way of the drain.
func (r *restarter) Stop() {
	r.mu.Lock()
	defer r.mu.Unlock()
	r.waiting = false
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
		r.gaveUp = ""
		work = r.Work()
		log.Printf("restart now, cuts: %s", orNone(strings.Join(work, "; ")))
		return work, false, r.start()
	}
	if r.waiting || r.fired.Load() {
		return r.Work(), r.waiting, nil
	}
	r.gaveUp = ""
	land.Hold(true) // no new landing, launch or supervisor work: the wait ends
	launching.hold(true)
	if r.ctl != nil {
		r.ctl.Hold(true)
	}
	if r.quiet() {
		return nil, false, r.start()
	}
	work = r.Work() // read under the holds: nothing joins it but the butler's own work
	r.waiting = true
	r.gen++
	log.Printf("restart waits up to %s for: %s", r.max, orNone(strings.Join(work, "; ")))
	go r.wait(r.gen, time.Now().Add(r.max))
	return work, true, nil
}

// wait restarts core once nothing runs, unless wait gen ended before. Past end it gives up.
func (r *restarter) wait(gen int, end time.Time) {
	for {
		time.Sleep(r.poll)
		r.mu.Lock()
		if !r.waiting || r.gen != gen {
			r.mu.Unlock()
			return
		}
		if r.quiet() {
			if err := r.start(); err != nil {
				r.gaveUp = fmt.Sprintf("restart failed at %s: %v", time.Now().Format("15:04"), err)
				log.Print(r.gaveUp)
			}
			r.mu.Unlock()
			return
		}
		if time.Now().After(end) {
			r.waiting = false
			r.gaveUp = fmt.Sprintf("restart given up at %s after %s, it waited for: %s",
				time.Now().Format("15:04"), r.max, orNone(strings.Join(r.Work(), "; ")))
			log.Print(r.gaveUp)
			r.lift()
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
	launching.hold(false)
	if r.ctl != nil {
		r.ctl.Hold(false)
	}
	for _, m := range []*butler.Manager{r.butler, r.sup} {
		if m != nil {
			m.Release()
		}
	}
}

// errOlderCore refuses to cut the work of a core that cannot name it.
var errOlderCore = errors.New("the running core is older than this command and cannot wait for its work: check that no turn or landing runs, then `crow core restart now`")

// installRestart lets an install go on past a core it may not restart: the hint is printed.
func installRestart(err error, stdout io.Writer) error {
	if errors.Is(err, errOlderCore) {
		fmt.Fprintln(stdout, "not restarted:", err)
		return nil
	}
	return err
}

// restartCore asks the running core to restart and says what it waits for or cuts. A core that is
// down is started by systemd directly.
func restartCore(cfg config.Config, now bool, stdout io.Writer) error {
	return restartWith(newCoreClient(cfg.Serve.Socket).http, now, stdout,
		func() error { return systemctl(stdout, "restart", unitName) }, unitPID)
}

// callRestart calls /api/restart. code is 0 when no core answered.
func callRestart(h *http.Client, method string, body []byte) (rep api.RestartReply, code int, err error) {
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

// restartStatus prints the restart that waits or was given up, nothing without one.
func restartStatus(h *http.Client, stdout io.Writer) {
	rep, _, err := callRestart(h, "GET", nil)
	switch {
	case err != nil: // down or older: the unit lines tell
	case rep.Waiting:
		fmt.Fprintf(stdout, "restart waits for: %s\n", orNone(strings.Join(rep.Work, "; ")))
	case rep.GaveUp != "":
		fmt.Fprintln(stdout, rep.GaveUp)
	}
}

func restartWith(h *http.Client, now bool, stdout io.Writer, direct func() error, pid func() (int, error)) error {
	rep, code, err := callRestart(h, "GET", nil)
	switch {
	case errors.Is(err, os.ErrNotExist) || errors.Is(err, syscall.ECONNREFUSED): // no core on the socket
		return direct()
	case code == http.StatusNotFound && now:
		fmt.Fprintln(stdout, "the running core is older than this command and cannot name its work: restart now may cut a turn or a landing")
		return direct()
	case code == http.StatusNotFound:
		return errOlderCore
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
	if rep, _, err = callRestart(h, "POST", body); err != nil {
		return err
	}
	if rep.Waiting {
		if len(rep.Work) == 0 {
			fmt.Fprintln(stdout, "core restarts by itself in a moment: its work just ended")
		} else {
			printWork(stdout, "core restarts by itself once this ends:", rep.Work)
		}
		fmt.Fprintf(stdout, "it gives up after %s, `crow core status` then says so; `crow core restart now` does not wait\n", restartWait)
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
