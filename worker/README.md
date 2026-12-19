# TML Clip Pipeline — analysis worker

The GitHub Pages site is the front end. The analysis API runs separately as a Cloudflare Worker.

## What this stage does
- Reads caption tracks exposed by a public YouTube video.
- Sends transcript sections to Gemini for candidate discovery.
- Returns candidate titles, categories, reasons, hooks, and absolute in/out timestamps.
- The site can export an SRT subtitle file for each candidate.

## What it does not do yet
- It does not download or render the YouTube video.
- It does not create vertical MP4 files.
- Caption retrieval can fail when captions are disabled, unavailable, or blocked by YouTube.
- Gemini free-tier quotas and Cloudflare free-tier limits apply; this is not unlimited processing.

Only process videos you own or have permission to edit. A public link is not permission to download or republish the video.

## Deploy the Worker (one-time setup)
1. Create a free Cloudflare account and open **Workers & Pages**.
2. Create a Worker, choose the option to start from a Hello World example, then open **Edit code**.
3. Replace the editor contents with the complete code in `worker/src/index.js` from this repository, then Deploy.
4. In the Worker, open **Settings → Variables and Secrets**. Add these as secrets:
   - `GEMINI_API_KEY`: an API key created in Google AI Studio.
   - `APP_TOKEN`: a long random private string you create. Do not share it or commit it to GitHub.
5. Under Variables, add `GEMINI_MODEL` with value `gemini-2.5-flash` if the model variable is not already present. The source has this default too.
6. Save and deploy the Worker again. Copy its `https://….workers.dev` address.
7. Open the [TML Clip Pipeline](https://zoya-editor.github.io/tml-clip-pipeline/). Paste the Worker address and the same `APP_TOKEN` into the setup fields, then paste a YouTube URL and Analyze.

The API key and app token belong in Cloudflare secrets, never in the public GitHub Pages source. The app token is kept in this browser session; the Worker URL is remembered in this browser.

## Local deployment with Wrangler (optional)
From the `worker` directory, install Wrangler and run `npx wrangler deploy`. Set secrets with `npx wrangler secret put GEMINI_API_KEY` and `npx wrangler secret put APP_TOKEN`.

## Troubleshooting
- **No captions:** the video has no public caption track or YouTube blocked caption retrieval.
- **Unauthorized:** the app token in the page must exactly match the Worker `APP_TOKEN` secret.
- **AI quota/model error:** check the Gemini API key, selected model availability, and current quota in Google AI Studio.
- **Too long:** the first version caps transcript analysis at eight sections to stay within serverless/free-tier limits.
