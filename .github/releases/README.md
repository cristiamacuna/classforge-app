Release manifests created by the manual `Release Images` workflow are stored here.

Each file is named `<release_id>.json` and pins the exact image set for a deployable release.

The manual `Deploy To Dev` and `Deploy To Prod` workflows read these manifests so humans choose a release id instead of individual image tags.

Image hosts in these examples are the placeholder `YOUR_REGISTRY.azurecr.io`. The release workflow writes the real host from the `CONTAINER_REGISTRY` Actions variable.
