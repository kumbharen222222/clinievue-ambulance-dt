# Clinivue Deployment Guide 🚀

Clinivue is composed of two main services:
- **Frontend**: React + Vite + Tailwind CSS
- **Backend**: FastAPI + Uvicorn (Python)

---

## Option 1: One-Click Blueprint Deployment on Render (Recommended)

Render can automatically build and host both your backend and frontend using the included `render.yaml`.

### Steps:
1. Push your Clinivue repository to **GitHub** or **GitLab**.
2. Log into [Render Dashboard](https://dashboard.render.com/).
3. Click **New +** -> **Blueprints**.
4. Connect your GitHub repository containing Clinivue.
5. Render will automatically detect `render.yaml` and create two services:
   - `clinivue-backend` (Python Web Service)
   - `clinivue-frontend` (Static Site)
6. Set the required Environment Variables in the Render dashboard:
   - `GEMINI_API_KEY`: Your Google Gemini API Key
   - `GROQ_API_KEY`: Your Groq API Key
7. Click **Apply**. Render will deploy both services!

---

## Option 2: Deploy Frontend on Vercel & Backend on Render

### Step 1: Deploy Backend to Render
1. In [Render Dashboard](https://dashboard.render.com/), click **New +** -> **Web Service**.
2. Connect your repository and set:
   - **Root Directory**: `backend`
   - **Runtime**: `Python 3`
   - **Build Command**: `pip install -r requirements.txt`
   - **Start Command**: `uvicorn app.main:app --host 0.0.0.0 --port $PORT`
3. Add Environment Variables:
   - `GEMINI_API_KEY`: `<your-gemini-key>`
   - `GROQ_API_KEY`: `<your-groq-key>`
4. Click **Create Web Service**. Once deployed, copy your backend URL (e.g. `https://clinivue-backend.onrender.com`).

### Step 2: Deploy Frontend to Vercel
1. Log into [Vercel Dashboard](https://vercel.com/) and click **Add New Project**.
2. Import your GitHub repository.
3. Set **Framework Preset**: `Vite`
4. Set **Root Directory**: `frontend`
5. Under **Environment Variables**, add:
   - `VITE_API_BASE_URL`: `https://clinivue-backend.onrender.com` (Your deployed Render backend URL)
6. Click **Deploy**.

---

## Option 3: Docker & Docker Compose (Self-Hosting / VPS)

You can run the full stack on any VPS (DigitalOcean, AWS EC2, Linode) using Docker.

### 1. Build and Run Backend Container
```bash
cd backend
docker build -t clinivue-backend .
docker run -d -p 8000:8000 \
  -e GEMINI_API_KEY="your_gemini_key" \
  -e GROQ_API_KEY="your_groq_key" \
  clinivue-backend
```

### 2. Build Frontend Static Bundle
```bash
cd frontend
npm install
VITE_API_BASE_URL="http://your-server-ip:8000" npm run build
```
Upload the generated `dist/` directory to Nginx, Caddy, or Apache.

---

## Environment Variables Checklist

| Environment Variable | Service | Required | Description |
| -------------------- | ------- | -------- | ----------- |
| `VITE_API_BASE_URL`  | Frontend | Yes (Prod) | URL of deployed FastAPI backend |
| `VITE_FIREBASE_API_KEY` | Frontend | Optional | Custom Firebase Auth key |
| `GEMINI_API_KEY`    | Backend  | Yes | Primary Google Gemini AI API key |
| `GROQ_API_KEY`      | Backend  | Optional | Fallback Groq Llama 3.3 model key |
