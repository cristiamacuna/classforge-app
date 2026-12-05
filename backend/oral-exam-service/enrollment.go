package main

import (
    "fmt"
    "os"
    "path/filepath"
)

var enrollmentUploadDir = "./uploads"

// SetEnrollmentDir configures the base directory where teacher enrollment WAVs are stored
// when running in local-disk mode.
func SetEnrollmentDir(dir string) {
    enrollmentUploadDir = dir
}

func enrollmentBlobName(teacherID string) string {
    return "enrollments/" + teacherID + ".wav"
}

func enrollmentWavPath(teacherID string) string {
    return filepath.Join(enrollmentUploadDir, "enrollments", teacherID+".wav")
}

// EnrollmentExists reports whether a teacher voice enrollment has been saved.
func EnrollmentExists(teacherID string) bool {
    if BlobStorageEnabled() {
        return BlobFileExists(enrollmentBlobName(teacherID))
    }
    _, err := os.Stat(enrollmentWavPath(teacherID))
    return err == nil
}

// SaveEnrollmentAudio converts the given audio file to WAV and saves it as the
// teacher enrollment recording, replacing any previous enrollment.
func SaveEnrollmentAudio(srcPath, teacherID string) error {
    if BlobStorageEnabled() {
        tmpPath := srcPath + "_enroll.wav"
        if err := convertToWavAt(srcPath, tmpPath); err != nil {
            return fmt.Errorf("convert enrollment: %w", err)
        }
        defer os.Remove(tmpPath)
        return UploadToBlob(tmpPath, enrollmentBlobName(teacherID))
    }
    dest := enrollmentWavPath(teacherID)
    if err := os.MkdirAll(filepath.Dir(dest), 0755); err != nil {
        return fmt.Errorf("create uploads dir: %w", err)
    }
    return convertToWavAt(srcPath, dest)
}

// DeleteEnrollment removes the teacher voice enrollment.
func DeleteEnrollment(teacherID string) error {
    if BlobStorageEnabled() {
        return DeleteFromBlob(enrollmentBlobName(teacherID))
    }
    return os.Remove(enrollmentWavPath(teacherID))
}

// GetEnrollmentPath returns a local filesystem path to the teacher-enrollment WAV
// suitable for use in the processing pipeline. In blob mode the file is downloaded
// into tmpDir on the fly. Returns ("", false) when no enrollment has been recorded.
func GetEnrollmentPath(tmpDir, teacherID string) (string, bool) {
    if !EnrollmentExists(teacherID) {
        return "", false
    }
    if !BlobStorageEnabled() {
        return enrollmentWavPath(teacherID), true
    }
    localPath := filepath.Join(tmpDir, "enrollment.wav")
    if err := DownloadFromBlob(enrollmentBlobName(teacherID), localPath); err != nil {
        return "", false
    }
    return localPath, true
}
