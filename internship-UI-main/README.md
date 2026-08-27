# RR Flow

A role-based UI prototype for managing **Release Requests (RRs)** through their full lifecycle — from drafting and documentation to team approvals and deployment tracking.

## What it does

The portal simulates an internal tool used by data pipeline teams to coordinate releases. Different roles see different views:

- **Developer** — fills out the RR Form and RR Document, then tracks approval status through a live chat interface
- **RR Manager** — oversees all open RRs, release pipeline, and team workload
- **RR Team** — reviews incoming tasks, approves or requests revisions, communicates via the approval chat

## Approval flows

| Submission type | Approval stages |
|---|---|
| **RR Form** (Normal / Minor / Bug Fix) | RR Team only |
| **RR Document** (Normal RR) | RR Team → Privacy Team → TOPs Team |
| **Minor RR Document** | RR Team only |

All approval screens support a **side-by-side split view** — the form or document stays visible on the left while the approval chat panel opens on the right.

## Running locally

```bash
npm install
npm run dev
```

Open [http://localhost:5173](http://localhost:5173) and select a role to get started.

## Tech stack

React · TypeScript · Vite · Tailwind CSS v4 · shadcn/ui · @carbon/icons-react
