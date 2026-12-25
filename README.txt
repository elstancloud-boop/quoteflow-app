QuoteFlow - procurement quotation agent (testable MVP)

RUN ON YOUR COMPUTER
1. Install Node.js 18+ (nodejs.org).
2. Windows: double-click start.bat. Others: npm install && npm start
3. Open http://localhost:3000, create an account, go to the Mailbox tab.

DEPLOY ONLINE (so testers get a link)
- Render.com: push this folder to a GitHub repo, then New > Blueprint (render.yaml is included). SECRET_KEY is generated for you.
- Any Docker host: use the Dockerfile. Set SECRET_KEY (long random text) and mount a persistent disk at /app/data (or set DATA_DIR).
- Free hosts may wipe data on restart. Use a persistent disk for real testing.

OPTIONAL AI QUOTE READING
Set LLM_API_KEY (OpenAI-compatible). Optional: LLM_MODEL, LLM_BASE_URL.
