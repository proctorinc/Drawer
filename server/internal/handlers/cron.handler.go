package handlers

import (
	"context"
	"crypto/subtle"
	"database/sql"
	"drawer-service-backend/internal/config"
	requestContext "drawer-service-backend/internal/context"
	"errors"
	"log"
	"net/http"

	"github.com/gin-gonic/gin"
)

// CronSecretHeader carries CRON_SECRET from the Cloud Scheduler job.
const CronSecretHeader = "X-Cron-Secret"

// CronJob is one app's timed jobs, run once per tick
type CronJob func(ctx context.Context, cfg *config.Config, db *sql.DB) error

// CronTick runs the timed jobs once, in order: each app's (the Daily Doodle's event and
// prompt broadcasts and duel reminders, Late Edition's crossword sync and health check).
// Cloud Run only gives the server CPU while a request is in flight, so the in-process
// tickers stall on a quiet app; a scheduler hitting this keeps them on time. Every job
// claims its work first, so overlapping with a ticker never does it twice. One job failing
// doesn't stop the rest.
func CronTick(jobs ...CronJob) gin.HandlerFunc {
	return func(c *gin.Context) {
		appCtx := requestContext.GetCtx(c)
		secret := appCtx.Config.CronSecret
		if secret == "" {
			c.Status(http.StatusNotFound)
			return
		}
		if subtle.ConstantTimeCompare([]byte(c.GetHeader(CronSecretHeader)), []byte(secret)) != 1 {
			c.Status(http.StatusUnauthorized)
			return
		}

		ctx := c.Request.Context()
		var err error
		for _, job := range jobs {
			err = errors.Join(err, job(ctx, appCtx.Config, appCtx.DB))
		}
		if err != nil {
			log.Printf("cron tick: %v", err)
			c.Status(http.StatusInternalServerError)
			return
		}
		c.Status(http.StatusNoContent)
	}
}
