package api

// Inputs of the land tick (item_275): the finished runs of the dispatch section and the
// project registry. The tick itself lives in crow-core serve (land_cmd.go).

import (
	"crow-core/internal/land"
	"crow-core/internal/work"
)

// FinishedRuns are the finished rows of the dispatch section, with their shipping block.
func (s *Server) FinishedRuns() ([]land.Run, error) {
	m, err := s.live("dispatch")
	if err != nil {
		return nil, err
	}
	return land.FinishedRows(m), nil
}

// RegistryProjects are the registered projects with their path and scope.
func (s *Server) RegistryProjects() ([]land.Project, error) {
	var reg []work.Project
	if e := s.ext["projects"]; e != nil {
		m, _ := s.extSection(e, true).Data.(map[string]any)
		reg = work.Registry(m)
	}
	out := make([]land.Project, 0, len(reg))
	for _, p := range reg {
		out = append(out, land.Project{Name: p.Name, Path: p.Path, Scope: p.Scope})
	}
	return out, nil
}
