package handlers

import (
	"context"
	"database/sql"
	"drawer-service-backend/internal/config"
	requestContext "drawer-service-backend/internal/context"
	"errors"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"

	"github.com/gin-gonic/gin"
)

// The secret checks come before any job runs, so these need no database
func TestCronTickNeedsTheSecret(t *testing.T) {
	gin.SetMode(gin.TestMode)
	cases := []struct {
		name, configured, sent string
		want                   int
	}{
		{"off when unset", "", "", http.StatusNotFound},
		{"off when unset, even with a header", "", "anything", http.StatusNotFound},
		{"missing header", "s3cret", "", http.StatusUnauthorized},
		{"wrong secret", "s3cret", "guess", http.StatusUnauthorized},
	}
	for _, tc := range cases {
		t.Run(tc.name, func(t *testing.T) {
			router := gin.New()
			router.Use(func(c *gin.Context) {
				c.Set(requestContext.AppContextKey, &requestContext.AppContext{Config: &config.Config{CronSecret: tc.configured}})
			})
			router.POST("/cron/tick", CronTick())
			req := httptest.NewRequest("POST", "/cron/tick", nil)
			if tc.sent != "" {
				req.Header.Set(CronSecretHeader, tc.sent)
			}
			recorder := httptest.NewRecorder()
			router.ServeHTTP(recorder, req)
			if recorder.Code != tc.want {
				t.Errorf("got %d, want %d", recorder.Code, tc.want)
			}
		})
	}
}

// Every app's jobs run, in order, even after one fails; the tick then reports the failure
func TestCronTickRunsEveryJob(t *testing.T) {
	gin.SetMode(gin.TestMode)
	var ran []string
	job := func(name string, err error) CronJob {
		return func(context.Context, *config.Config, *sql.DB) error {
			ran = append(ran, name)
			return err
		}
	}
	router := gin.New()
	router.Use(func(c *gin.Context) {
		c.Set(requestContext.AppContextKey, &requestContext.AppContext{Config: &config.Config{CronSecret: "s3cret"}})
	})
	router.POST("/cron/tick", CronTick(job("doodle", errors.New("boom")), job("crossword", nil)))
	req := httptest.NewRequest("POST", "/cron/tick", nil)
	req.Header.Set(CronSecretHeader, "s3cret")
	recorder := httptest.NewRecorder()
	router.ServeHTTP(recorder, req)
	if recorder.Code != http.StatusInternalServerError {
		t.Errorf("got %d, want 500", recorder.Code)
	}
	if strings.Join(ran, ",") != "doodle,crossword" {
		t.Errorf("ran %v, want doodle then crossword", ran)
	}
}
