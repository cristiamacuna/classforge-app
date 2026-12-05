package main

import (
	"context"
	"fmt"
	"io"
	"os"
	"strings"
	"time"

	"github.com/Azure/azure-sdk-for-go/sdk/storage/azblob"
	"github.com/Azure/azure-sdk-for-go/sdk/storage/azblob/blob"
	"github.com/Azure/azure-sdk-for-go/sdk/storage/azblob/sas"
)

var (
	blobStorageClient *azblob.Client
	blobContainerName string
	blobAccountName   string
	blobAccountKey    string
)

// InitBlobStorage initialises the Azure Blob Storage client from a connection string.
func InitBlobStorage(connString, container string) error {
	client, err := azblob.NewClientFromConnectionString(connString, nil)
	if err != nil {
		return fmt.Errorf("init blob client: %w", err)
	}
	blobStorageClient = client
	blobContainerName = container
	name, key, err := parseConnectionString(connString)
	if err != nil {
		return fmt.Errorf("parse storage connection string: %w", err)
	}
	blobAccountName = name
	blobAccountKey = key
	return nil
}

// BlobStorageEnabled returns true when Azure Blob Storage has been initialised.
func BlobStorageEnabled() bool {
	return blobStorageClient != nil
}

// UploadToBlob uploads a local file to Azure Blob Storage at the Cool access tier.
func UploadToBlob(localPath, blobName string) error {
	f, err := os.Open(localPath)
	if err != nil {
		return fmt.Errorf("open %s: %w", localPath, err)
	}
	defer f.Close()

	tier := blob.AccessTierCool
	_, err = blobStorageClient.UploadStream(
		context.Background(), blobContainerName, blobName, f,
		&azblob.UploadStreamOptions{AccessTier: &tier},
	)
	return err
}

// DownloadFromBlob downloads a blob to a local file path.
func DownloadFromBlob(blobName, localPath string) error {
	f, err := os.Create(localPath)
	if err != nil {
		return fmt.Errorf("create %s: %w", localPath, err)
	}
	defer f.Close()

	resp, err := blobStorageClient.DownloadStream(
		context.Background(), blobContainerName, blobName, nil,
	)
	if err != nil {
		return fmt.Errorf("download %s: %w", blobName, err)
	}
	defer resp.Body.Close()

	_, err = io.Copy(f, resp.Body)
	return err
}

// DeleteFromBlob removes a blob from the container.
func DeleteFromBlob(blobName string) error {
	_, err := blobStorageClient.DeleteBlob(context.Background(), blobContainerName, blobName, nil)
	return err
}

// BlobFileExists returns true if the named blob exists in the container.
func BlobFileExists(blobName string) bool {
	bc := blobStorageClient.ServiceClient().
		NewContainerClient(blobContainerName).
		NewBlobClient(blobName)
	_, err := bc.GetProperties(context.Background(), nil)
	return err == nil
}

func GetBlobSASURL(blobName string) (string, error) {
	if blobAccountName == "" || blobAccountKey == "" {
		return "", fmt.Errorf("storage credentials not configured")
	}
	cred, err := azblob.NewSharedKeyCredential(blobAccountName, blobAccountKey)
	if err != nil {
		return "", fmt.Errorf("create shared key credential: %w", err)
	}
	sv := sas.BlobSignatureValues{
		ContainerName: blobContainerName,
		BlobName:      blobName,
		Permissions:   "r",
		StartTime:     time.Now().UTC().Add(-5 * time.Minute),
		ExpiryTime:    time.Now().UTC().Add(15 * time.Minute),
		Protocol:      sas.ProtocolHTTPS,
	}
	queryParams, err := sv.SignWithSharedKey(cred)
	if err != nil {
		return "", fmt.Errorf("sign sas token: %w", err)
	}
	return fmt.Sprintf("https://%s.blob.core.windows.net/%s/%s?%s",
		blobAccountName, blobContainerName, blobName, queryParams.Encode()), nil
}

func parseConnectionString(conn string) (string, string, error) {
	var name, key string
	for _, part := range strings.Split(conn, ";") {
		if part == "" {
			continue
		}
		kv := strings.SplitN(part, "=", 2)
		if len(kv) != 2 {
			continue
		}
		switch strings.ToLower(strings.TrimSpace(kv[0])) {
		case "accountname":
			name = kv[1]
		case "accountkey":
			key = kv[1]
		}
	}
	if name == "" || key == "" {
		return "", "", fmt.Errorf("connection string missing account name or key")
	}
	return name, key, nil
}
