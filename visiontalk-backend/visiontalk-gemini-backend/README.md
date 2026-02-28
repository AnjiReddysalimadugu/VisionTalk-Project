# VisionTalk Gemini Backend

A dedicated Gemini-only backend for VisionTalk, providing vision capabilities for visually impaired users.

## Quick Start

1. **Install dependencies:**
   ```bash
   npm install
   ```

2. **Set up environment variables:**
   ```bash
   cp .env.example .env
   ```

3. **Add your Gemini API key:**
   - Open `.env` file
   - Get your API key from [Google AI Studio](https://aistudio.google.com/app/apikey)
   - Set `GEMINI_API_KEY=your_api_key_here`

4. **Run the server:**
   ```bash
   npm run dev
   ```

   The server will start on `http://localhost:8080` (or the port specified in `PORT` env variable).

## Environment Variables

- `GEMINI_API_KEY` (required): Your Gemini API key from Google AI Studio
- `GOOGLE_API_KEY` (alternative): Can be used instead of `GEMINI_API_KEY`
- `GEMINI_MODEL` (optional): Gemini model to use. Defaults to `gemini-2.5-flash`
- `PORT` (optional): Server port. Defaults to `8080`

## API Endpoints

### POST `/api/visiontalk`

Processes an image and question, returning a text response.

**Request Body:**
```json
{
  "imageBase64": "data:image/png;base64,...",
  "question": "What do you see?",
  "history": [
    { "role": "user", "content": "Previous question" },
    { "role": "assistant", "content": "Previous answer" }
  ]
}
```

**Response:**
```json
{
  "answer": "Response text from Gemini"
}
```

**Error Response:**
```json
{
  "error": "Error message"
}
```

### GET `/health`

Health check endpoint.

**Response:**
```json
{
  "ok": true
}
```

## Getting a Gemini API Key

1. Visit [Google AI Studio](https://aistudio.google.com/app/apikey)
2. Sign in with your Google account
3. Click "Create API Key"
4. Copy the key and add it to your `.env` file

## ⚠️ Security Important Notes

### API Key Security

- **NEVER commit or share your API key**: The `.env` file is automatically ignored by git (see `.gitignore`)
- **NEVER log API keys**: The backend code never logs the actual API key value
- **If your API key is leaked**: 
  1. Immediately go to [Google AI Studio](https://aistudio.google.com/app/apikey)
  2. Delete the compromised key
  3. Create a new API key
  4. Update your `.env` file with the new key
  5. Restart the backend server

### Best Practices

- Keep your `.env` file local only
- Use `.env.example` as a template (without real keys)
- Rotate API keys periodically
- Never share screenshots or code that might expose your key

## Notes

- The backend uses the last 12 messages from history for context
- Images must be provided as data URLs (base64 encoded)
- The backend includes safety instructions for visually impaired users
- All responses are logged safely (no full base64 data is logged)
- API keys are never logged or exposed in any way