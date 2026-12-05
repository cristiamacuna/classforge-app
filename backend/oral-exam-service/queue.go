package main

import (
	"log"
	"time"
)

type processingJob struct {
	examID           string
	audioRef         string
	teacherClerkID   string
	speakersExpected int
	excludedSegments []TimeSegment
}

// ProcessingQueue serialises pipeline work so only one exam is processed at a
// time. This prevents concurrent access to the shared teacher-enrollment audio
// and guarantees uploads are handled first-in, first-out.
type ProcessingQueue struct {
	ch chan processingJob
}

// NewProcessingQueue creates the queue and starts its single background worker.
func NewProcessingQueue(pipeline *Pipeline) *ProcessingQueue {
	q := &ProcessingQueue{ch: make(chan processingJob, 256)}
	go q.worker(pipeline)
	return q
}

// Enqueue adds a job to the back of the queue.
func (q *ProcessingQueue) Enqueue(examID, audioRef, teacherClerkID string, speakersExpected int, excludedSegments []TimeSegment) {
	log.Printf("[queue] Enqueuing exam %s (depth ~%d)", examID, len(q.ch))
	q.ch <- processingJob{
		examID:           examID,
		audioRef:         audioRef,
		teacherClerkID:   teacherClerkID,
		speakersExpected: speakersExpected,
		excludedSegments: excludedSegments,
	}
}

func (q *ProcessingQueue) worker(pipeline *Pipeline) {
	for job := range q.ch {
		pipeline.Process(job.examID, job.audioRef, job.teacherClerkID, job.speakersExpected, job.excludedSegments)
	}
}

// StartWatchdog requeues exams that have been stuck in processing for too long.
func (q *ProcessingQueue) StartWatchdog(store *Store, interval, staleAfter time.Duration) {
	go func() {
		ticker := time.NewTicker(interval)
		defer ticker.Stop()
		for range ticker.C {
			cutoff := time.Now().Add(-staleAfter)
			var recs []OralExamRecord
			if err := store.db.Where("status = ? AND updated_at < ?", "processing", cutoff).Find(&recs).Error; err != nil {
				log.Printf("[queue] watchdog query failed: %v", err)
				continue
			}
			now := time.Now()
			for _, r := range recs {
				log.Printf("[queue] watchdog warning: exam %s stuck since %s", r.ID, r.UpdatedAt)
				if err := store.db.Model(&OralExamRecord{}).
					Where("id = ?", r.ID).
					Updates(map[string]interface{}{
						"status":     "pending",
						"updated_at": now,
					}).Error; err != nil {
					log.Printf("[queue] watchdog update failed for %s: %v", r.ID, err)
					continue
				}
				q.Enqueue(r.ID, r.AudioFile, r.TeacherClerkID, r.SpeakersExpected, nil)
			}
		}
	}()
}
