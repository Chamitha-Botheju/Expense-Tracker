# SpendWise — Personal Expense Tracker

SpendWise is a full-stack personal expense tracker built with React, Vite, Express, Better Auth, and Neon PostgreSQL.

See the [production deployment guide](docs/deployment.md) for Render, Vercel,
authentication, TLS, and the database migration procedure.

## Project Structure

```text
spendwise/
├── .gitignore              # Excludes node_modules, .env files, and build artifacts
├── README.md
├── client/                 # Frontend (React + Vite + JavaScript)
│   ├── .env.example        # Frontend environment variable template
│   ├── package.json
│   └── src/
└── server/                 # Backend (Node.js + Express)
    ├── .env.example        # Backend environment variable template
    ├── package.json
    └── src/
        ├── app.js          # Express app, middleware, and /api/health route
        └── server.js       # HTTP server entry point
```

## Prerequisites

- **Node.js** v20+ (tested on v22.20.0)
- **npm** v10+

## Environment Setup

Before running either application, copy the example environment files and fill in your local values (never commit `.env` files):

```bash
# In client/
cp .env.example .env

# In server/
cp .env.example .env
```

## Running Locally

You can run the frontend and backend independently in separate terminals.

### 1. Run the Backend (`server`)

```bash
cd server
npm install
npm run dev
```

The API server will start on `http://localhost:5000`. You can verify it by visiting `http://localhost:5000/api/health`.

### 2. Run the Frontend (`client`)

```bash
cd client
npm install
npm run dev
```

The Vite dev server will start on `http://localhost:5173`.
