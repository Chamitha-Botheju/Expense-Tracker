# SpendWise Frontend (`client`)

This directory contains the frontend Single-Page Application (SPA) for **SpendWise — Personal Expense Tracker**.

## Purpose

The client application provides the user interface for authentication, interactive dashboard analytics, financial space management, unified transaction tracking (`income`, `expense`, `transfer`, `opening_balance`), category management, and monthly budget tracking.

## Technology Stack

- **Core:** React 19, Vite, JavaScript
- **Routing & Forms:** React Router 7, React Hook Form, Zod
- **UI & Charts:** Tailwind CSS v4, Radix UI, Lucide React, Recharts
- **Authentication Client:** Better Auth (`better-auth/react`)
- **Testing & Linting:** Vitest, Testing Library, Oxlint

## Setup & Commands

For prerequisites, environment configuration, and full-stack local development instructions, see the [root README](../README.md).

Common scripts from `client/`:

```bash
npm run dev      # Start Vite dev server (http://localhost:5173, proxies /api to localhost:5000)
npm test         # Run Vitest unit & component tests
npm run lint     # Run Oxlint
npm run build    # Build production bundle to dist/
```
