// Command crossword backfills mini crosswords: for each play day in a range it scrapes the
// puzzle from the answer site at CROSSWORD_SOURCE_URL, rebuilds and checks its grid, and
// saves it.
//
//	go run ./cmd/crossword -from 2026-10-01 -to 2026-10-31 [-dry-run] [-force]
//
// With -describe it scrapes nothing, and has the AI write the title and theme for
// saved puzzles in the range that have none (all of them with -force). The AI is the one
// the admin screen sets, falling back to OPENAI_API_KEY.
//
// The database is DATABASE_URL: a libsql:// URL (Turso, with DATABASE_TOKEN as its auth
// token) or a local sqlite file, by default drawer.db in the current directory.
package main

import (
	"context"
	"database/sql"
	"drawer-service-backend/internal/config"
	"drawer-service-backend/internal/crossword"
	"drawer-service-backend/internal/duel"
	"errors"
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
	from := flag.String("from", "", "first play day, YYYY-MM-DD")
	to := flag.String("to", "", "last play day, YYYY-MM-DD (default: -from)")
	dryRun := flag.Bool("dry-run", false, "print the puzzles without touching the database")
	force := flag.Bool("force", false, "fetch dates that are already saved too")
	describe := flag.Bool("describe", false, "write AI titles for saved puzzles instead of scraping")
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
	if *describe {
		if db == nil {
			log.Fatal("-describe needs the database: drop -dry-run")
		}
		os.Exit(describeRange(ctx, db, first, last, *force))
	}
	source := os.Getenv("CROSSWORD_SOURCE_URL")
	if source == "" {
		log.Fatal("set CROSSWORD_SOURCE_URL to the answer site to scrape")
	}
	src := crossword.NewScraper(source)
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

// describeRange writes details for the saved puzzles from first to last, returning the exit code.
func describeRange(ctx context.Context, db *sql.DB, first, last time.Time, force bool) int {
	cfg := &config.Config{OpenAIAPIKey: os.Getenv("OPENAI_API_KEY"), OpenAIBaseURL: os.Getenv("OPENAI_BASE_URL")}
	talker := duel.LoadTalker(ctx, db, cfg)
	if talker == nil {
		log.Print("the AI is off: turn the judges on or set OPENAI_API_KEY")
		return 1
	}
	code := 0
	for day := first; !day.After(last); day = day.AddDate(0, 0, 1) {
		date := day.Format(time.DateOnly)
		p, err := crossword.Get(ctx, db, date)
		if errors.Is(err, sql.ErrNoRows) {
			fmt.Printf("%s  not saved\n", date)
			continue
		}
		if err != nil {
			log.Fatal(err)
		}
		described, err := crossword.Described(ctx, db, date)
		if err != nil {
			log.Fatal(err)
		}
		if described && !force {
			fmt.Printf("%s  already has %q\n", date, p.Title)
			continue
		}
		d, err := crossword.Describe(ctx, talker, p)
		if err == nil {
			err = crossword.SaveDetails(ctx, db, date, d)
		}
		if err != nil {
			code = 1
			fmt.Printf("%s  FAILED: %v\n", date, err)
			continue
		}
		fmt.Printf("%s  %q  theme: %q\n", date, d.Title, d.Theme)
	}
	return code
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
