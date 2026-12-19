# TML Clip Pipeline

A separate workspace for The Movie List's long-form-to-shorts workflow.

## Current status

The first commit deploys a static GitHub Pages workspace with:
- YouTube URL parsing and basic video-link validation
- YouTube thumbnail preview
- A clearly labelled pipeline roadmap

**Not implemented yet:** automated transcript retrieval, AI clip discovery, subtitle generation, vertical video rendering, and MP4 downloads. GitHub Pages only hosts static files; those features require a separate backend/worker. The app must not claim to analyze or export a clip until that backend is connected.

## Deploy

The included GitHub Actions workflow deploys the repository to GitHub Pages on pushes to `main`. In the repository, open **Settings → Pages** and select **GitHub Actions** as the build and deployment source if it is not already selected.

This repository is independent of the TML Calls repository.
