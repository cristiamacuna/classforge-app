package main

import (
	"testing"
	"time"

	"gorm.io/driver/sqlite"
	"gorm.io/gorm"
	"gorm.io/gorm/logger"
)

func newTestStore(t *testing.T) *Store {
	t.Helper()
	db, err := gorm.Open(sqlite.Open(":memory:"), &gorm.Config{Logger: logger.Default.LogMode(logger.Silent)})
	if err != nil {
		t.Fatalf("open sqlite: %v", err)
	}
	if err := db.AutoMigrate(&OralExamRecord{}); err != nil {
		t.Fatalf("auto migrate: %v", err)
	}
	return NewStore(db)
}

func buildExam(id, classID string) *Exam {
	return &Exam{
		ID:             id,
		ClassID:        classID,
		Title:          "Test",
		Status:         StatusPending,
		CreatedAt:      time.Now(),
		UpdatedAt:      time.Now(),
		SpeakerNames:   map[string]string{},
		Transcripts:    []Transcript{},
		Scores:         []SpeakerScore{},
		TeacherInAudio: false,
	}
}

func TestStore_CreateAndGet(t *testing.T) {
	store := newTestStore(t)
	exam := buildExam("exam-1", "c1")
	store.Create(exam)

	got, ok := store.Get("exam-1")
	if !ok {
		t.Fatalf("expected exam to exist")
	}
	if got.Title != "Test" {
		t.Fatalf("unexpected title: %q", got.Title)
	}
}

func TestStore_Get_NotFound(t *testing.T) {
	store := newTestStore(t)
	if _, ok := store.Get("missing"); ok {
		t.Fatalf("expected exam to be absent")
	}
}

func TestStore_Update(t *testing.T) {
	store := newTestStore(t)
	exam := buildExam("exam-update", "class")
	store.Create(exam)
	store.Update("exam-update", func(e *Exam) {
		e.Status = StatusCompleted
	})
	got, ok := store.Get("exam-update")
	if !ok || got.Status != StatusCompleted {
		t.Fatalf("expected status completed, got %v %v", ok, got.Status)
	}
}

func TestStore_Delete(t *testing.T) {
	store := newTestStore(t)
	exam := buildExam("exam-delete", "class")
	store.Create(exam)
	if !store.Delete("exam-delete") {
		t.Fatalf("delete returned false")
	}
	if _, ok := store.Get("exam-delete"); ok {
		t.Fatalf("exam still exists after delete")
	}
}

func TestStore_List_ByClass(t *testing.T) {
	store := newTestStore(t)
	store.Create(buildExam("a1", "classA"))
	store.Create(buildExam("a2", "classA"))
	store.Create(buildExam("b1", "classB"))

	listA := store.List("classA")
	if len(listA) != 2 {
		t.Fatalf("expected 2 exams for classA, got %d", len(listA))
	}
	listB := store.List("classB")
	if len(listB) != 1 {
		t.Fatalf("expected 1 exam for classB, got %d", len(listB))
	}
}

func TestStore_GetForTeacher_DeniesOtherTeacher(t *testing.T) {
	store := newTestStore(t)
	exam := buildExam("exam-owner", "classA")
	exam.TeacherClerkID = "teacher-owner"
	store.Create(exam)

	if _, ok := store.GetForTeacher("exam-owner", "teacher-other"); ok {
		t.Fatalf("expected cross-tenant access to be denied")
	}
}

func TestStore_ListForTeacher_FiltersOtherTeachers(t *testing.T) {
	store := newTestStore(t)
	examA := buildExam("a1", "classA")
	examA.TeacherClerkID = "teacher-a"
	examB := buildExam("b1", "classA")
	examB.TeacherClerkID = "teacher-b"
	store.Create(examA)
	store.Create(examB)

	list := store.ListForTeacher("teacher-a", "classA")
	if len(list) != 1 {
		t.Fatalf("expected 1 exam, got %d", len(list))
	}
	if list[0].ID != "a1" {
		t.Fatalf("expected only teacher-a exam, got %q", list[0].ID)
	}
}
