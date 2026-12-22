package main

import (
	"maps"
	"slices"
	"sync"
)

// launchGate knows which parts of the tick start runs right now. A restart between the start of a
// run and its record leaves the run queued: the next tick starts it a second time.
type launchGate struct {
	mu   sync.Mutex
	held bool
	on   map[string]bool
}

// launching is the one gate of this core: the launch queue, the limit resume, autopilot and the
// scheduled starts go through it.
var launching = &launchGate{}

// begin reports whether name may start runs now. The caller calls end when it is done.
func (g *launchGate) begin(name string) bool {
	g.mu.Lock()
	defer g.mu.Unlock()
	if g.held {
		return false
	}
	if g.on == nil {
		g.on = map[string]bool{}
	}
	g.on[name] = true
	return true
}

func (g *launchGate) end(name string) {
	g.mu.Lock()
	defer g.mu.Unlock()
	delete(g.on, name)
}

// hold keeps new launches out while a restart waits. The next tick after a lifted hold catches up.
func (g *launchGate) hold(on bool) {
	g.mu.Lock()
	defer g.mu.Unlock()
	g.held = on
}

// work names what starts runs now.
func (g *launchGate) work() []string {
	g.mu.Lock()
	defer g.mu.Unlock()
	return slices.Sorted(maps.Keys(g.on))
}
