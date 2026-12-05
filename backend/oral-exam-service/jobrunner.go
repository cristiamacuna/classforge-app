package main

import (
	"context"
	"encoding/json"
	"fmt"
	"strconv"
	"time"

	"github.com/Azure/azure-sdk-for-go/sdk/azidentity"
	"github.com/Azure/azure-sdk-for-go/sdk/resourcemanager/appcontainers/armappcontainers/v3"
)

var azJobsClient *armappcontainers.JobsClient
var azJobConfig struct {
	subscriptionID string
	resourceGroup  string
	jobName        string
	callbackURL    string
	jobSecret      string
	image          string
	storageBucket  string
	appEnv         string
}

// InitJobRunner initialises the Azure Container Apps Jobs client.
func InitJobRunner(subscriptionID, resourceGroup, jobName, callbackURL, jobSecret, image, storageBucket, appEnv string) error {
	cred, err := azidentity.NewDefaultAzureCredential(nil)
	if err != nil {
		return fmt.Errorf("credential: %w", err)
	}
	client, err := armappcontainers.NewJobsClient(subscriptionID, cred, nil)
	if err != nil {
		return fmt.Errorf("jobs client: %w", err)
	}
	azJobsClient = client
	azJobConfig.subscriptionID = subscriptionID
	azJobConfig.resourceGroup = resourceGroup
	azJobConfig.jobName = jobName
	azJobConfig.callbackURL = callbackURL
	azJobConfig.jobSecret = jobSecret
	azJobConfig.image = image
	azJobConfig.storageBucket = storageBucket
	azJobConfig.appEnv = appEnv
	return nil
}

// JobRunnerEnabled returns true when the Azure job runner has been initialised.
func JobRunnerEnabled() bool {
	return azJobConfig.jobName != ""
}

// TriggerJob starts a new Container Apps Job execution for the given exam.
// Per-run env vars override the job template so each execution processes one exam.
func TriggerJob(examID, audioRef string, speakersExpected int, excludedSegments []TimeSegment, teacherClerkID string) error {
	segsJSON, _ := json.Marshal(excludedSegments)

	ptr := func(s string) *string { return &s }

	ctx, cancel := context.WithTimeout(context.Background(), 10*time.Second)
	defer cancel()

	_, err := azJobsClient.BeginStart(ctx,
		azJobConfig.resourceGroup,
		azJobConfig.jobName,
		&armappcontainers.JobsClientBeginStartOptions{
			Template: &armappcontainers.JobExecutionTemplate{
				Containers: []*armappcontainers.JobExecutionContainer{
					{
						Name:  ptr("oral-exam-processor"),
						Image: ptr(azJobConfig.image),
						Env: []*armappcontainers.EnvironmentVar{
							{Name: ptr("EXAM_ID"), Value: ptr(examID)},
							{Name: ptr("AUDIO_REF"), Value: ptr(audioRef)},
							{Name: ptr("SPEAKERS_EXPECTED"), Value: ptr(strconv.Itoa(speakersExpected))},
							{Name: ptr("EXCLUDED_SEGMENTS"), Value: ptr(string(segsJSON))},
							{Name: ptr("CALLBACK_URL"), Value: ptr(azJobConfig.callbackURL)},
							{Name: ptr("JOB_SECRET"), Value: ptr(azJobConfig.jobSecret)},
							{Name: ptr("TEACHER_CLERK_ID"), Value: ptr(teacherClerkID)},

							{Name: ptr("SPEECH_KEY"), SecretRef: ptr("speech-key")},
							{Name: ptr("SPEECH_REGION"), SecretRef: ptr("speech-region")},
							{Name: ptr("AZURE_STORAGE_CONNECTION_STRING"), SecretRef: ptr("storage-conn")},
							{Name: ptr("OPENAI_API_KEY"), SecretRef: ptr("openai-key")},
							{Name: ptr("AZURE_OPENAI_API_KEY"), SecretRef: ptr("openai-key")},
							{Name: ptr("AZURE_OPENAI_KEY"), SecretRef: ptr("openai-key")},
							{Name: ptr("AZURE_OPENAI_ENDPOINT"), SecretRef: ptr("openai-endpoint")},

							{Name: ptr("PROCESSOR_MODE"), Value: ptr("true")},
							{Name: ptr("APP_ENV"), Value: ptr(azJobConfig.appEnv)},
							{Name: ptr("AZURE_STORAGE_CONTAINER"), Value: ptr(azJobConfig.storageBucket)},
							{Name: ptr("AZURE_OPENAI_TRANSCRIPTION_DEPLOYMENT"), Value: ptr(getenv("AZURE_OPENAI_TRANSCRIPTION_DEPLOYMENT", "gpt-4o-transcribe"))},
							{Name: ptr("AZURE_OPENAI_DEPLOYMENT"), Value: ptr(getenv("AZURE_OPENAI_DEPLOYMENT", "gpt-4o"))},
							{Name: ptr("AZURE_OPENAI_MINI_DEPLOYMENT"), Value: ptr(getenv("AZURE_OPENAI_MINI_DEPLOYMENT", "gpt-4o-mini"))},
							{Name: ptr("AZURE_OPENAI_API_VERSION"), Value: ptr(getenv("AZURE_OPENAI_API_VERSION", "2024-02-01"))},
							{Name: ptr("AZURE_OPENAI_TRANSCRIPTION_API_VERSION"), Value: ptr(getenv("AZURE_OPENAI_TRANSCRIPTION_API_VERSION", getenv("AZURE_OPENAI_API_VERSION", "2024-02-01")))},
						},
					},
				},
			},
		},
	)
	return err
}
