package apps

import (
	"strings"
	"testing"
)

func TestSelect(t *testing.T) {
	doodle, crossword := App{Name: "doodle"}, App{Name: "crossword"}
	cases := []struct {
		spec string
		want string
		err  string
	}{
		{"", "doodle, crossword", ""},
		{"all", "doodle, crossword", ""},
		{"crossword", "crossword", ""},
		// The order is the registry's, not the value's
		{"crossword,doodle", "doodle, crossword", ""},
		{" doodle , ", "doodle", ""},
		{"wordle", "", "no app named wordle"},
		{"doodle,wordle", "", "no app named wordle"},
		{",", "", "names no app"},
	}
	for _, tc := range cases {
		t.Run(tc.spec, func(t *testing.T) {
			got, err := Select(tc.spec, doodle, crossword)
			if tc.err != "" {
				if err == nil || !strings.Contains(err.Error(), tc.err) {
					t.Fatalf("got error %v, want one containing %q", err, tc.err)
				}
				return
			}
			if err != nil {
				t.Fatal(err)
			}
			if Names(got) != tc.want {
				t.Errorf("got %q, want %q", Names(got), tc.want)
			}
		})
	}
}
