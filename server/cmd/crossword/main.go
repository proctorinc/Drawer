// Command crossword backfills mini crosswords: it scrapes the NYT Mini for each date in a
// range from an answer site, rebuilds and checks its grid, and saves it.
//
//	go run ./cmd/crossword -from 2026-10-01 -to 2026-10-31 [-dry-run] [-force]
//
// The database is DATABASE_URL: a libsql:// URL (Turso, with DATABASE_TOKEN as its auth
// token) or a local sqlite file, by default drawer.db in the current directory.
package main

import (
	"context"
	"database/sql"
	"drawer-service-backend/internal/crossword"
	"flag"
	"fmt"
	"log"
	"net/url"
	"os"
	"strings"
	"time"

	_ "github.com/mattn/go-sqlite3"
	_ "github.com/tursodatabase/libsql-client-go/libsql"
)

func main() {
	from := flag.String("from", "", "first NYT date, YYYY-MM-DD")
	to := flag.String("to", "", "last NYT date, YYYY-MM-DD (default: -from)")
	dryRun := flag.Bool("dry-run", false, "print the puzzles without touching the database")
	force := flag.Bool("force", false, "fetch dates that are already saved too")
	flag.Parse()
	if *to == "" {
		*to = *from
	}
	first, err := time.Parse(time.DateOnly, *from)
	if err != nil {
		log.Fatalf("-from: %v", err)
	}
	last, err := time.Parse(time.DateOnly, *to)
	if err != nil {
		log.Fatalf("-to: %v", err)
	}

	var db *sql.DB
	if !*dryRun {
		if db, err = openDB(); err != nil {
			log.Fatal(err)
		}
		defer db.Close()
	}

	ctx := context.Background()
	src := crossword.NewNYTMiniCrossword()
	failures := 0
	for day := first; !day.After(last); day = day.AddDate(0, 0, 1) {
		date := day.Format(time.DateOnly)
		if db != nil && !*force {
			missing, err := crossword.Missing(ctx, db, []string{date})
			if err != nil {
				log.Fatal(err)
			}
			if len(missing) == 0 {
				fmt.Printf("%s  already saved\n", date)
				continue
			}
		}

		started := time.Now()
		p, err := src.Fetch(ctx, date)
		if err == nil {
			err = p.Validate()
		}
		if err == nil && db != nil {
			err = crossword.Save(ctx, db, p)
		}
		took := time.Since(started).Round(100 * time.Millisecond)
		if err != nil {
			failures++
			fmt.Printf("%s  FAILED after %s: %v\n", date, took, err)
			continue
		}
		fmt.Printf("%s  %dx%d, %d clues, %s\n", date, p.Height(), p.Width(), len(p.Clues), took)
		for _, row := range p.Grid {
			fmt.Printf("    %s\n", strings.Join(strings.Split(row, ""), " "))
		}
	}
	if failures > 0 {
		os.Exit(1)
	}
}

func openDB() (*sql.DB, error) {
	dsn := os.Getenv("DATABASE_URL")
	if dsn == "" {
		dsn = "file:drawer.db?cache=shared&_journal=WAL&_timeout=5000"
	}
	if !strings.HasPrefix(dsn, "libsql://") {
		return sql.Open("sqlite3", dsn)
	}
	if token := os.Getenv("DATABASE_TOKEN"); token != "" {
		u, err := url.Parse(dsn)
		if err != nil {
			return nil, err
		}
		q := u.Query()
		q.Set("authToken", token)
		u.RawQuery = q.Encode()
		dsn = u.String()
	}
	return sql.Open("libsql", dsn)
}
