# TML Clip Pipeline

A separate workspace for The Movie List's long-form-to-shorts workflow.

## Current build

- GitHub Pages front end with YouTube URL input.
- Cloudflare Worker source for retrieving available YouTube caption tracks.
- Gemini-powered transcript analysis for funny moments, facts, stories, debates, opinions and reactions.
- Candidate titles, categories, reasons, hooks, in/out timestamps and scores.
- SRT subtitle export for each suggested clip.
- Private app-token check so the Worker is not an unauthenticated public endpoint.

## Not ready yet

- The Worker has **not** been deployed to a Cloudflare account or connected to a Gemini API key.
- YouTube caption retrieval may fail for videos without accessible captions or when YouTube blocks automated requests.
- Finished vertical MP4 rendering is not implemented. That requires authorized source-video access and a separate cloud rendering service; a YouTube embed cannot be exported as an MP4.
- Free-tier quotas and service limits apply; this is not unlimited processing.

## Setup

See [worker/README.md](worker/README.md) for one-time Cloudflare Worker and Gemini API setup.

Open the [TML Clip Pipeline site](https://zoya-editor.github.io/tml-clip-pipeline/).

Only process videos you own or have permission to edit. A public YouTube URL is not permission to download or republish its video.

This repository is independent of the TML Calls repository.
