# RR Portal: deployed architecture

How the app runs today on Databricks. Paste the diagram into any Mermaid viewer (GitHub, VS Code with a Mermaid extension, mermaid.live).

Colour key: each **Databricks capability has its own colour**; things that are not Databricks are white or grey.

```mermaid
%%{init: {'theme':'base','flowchart':{'curve':'basis','nodeSpacing':30,'rankSpacing':48,'htmlLabels':true},'themeVariables':{'fontFamily':'Segoe UI, system-ui, sans-serif','fontSize':'14px','lineColor':'#475569'}}}%%
flowchart TB
  classDef user fill:#ffffff,stroke:#334155,color:#0f172a,stroke-width:1.5px
  classDef app fill:#ffe4dc,stroke:#ff3621,color:#3a0f08,stroke-width:2px
  classDef lakebase fill:#d3f4ee,stroke:#0e9f8e,color:#06322d,stroke-width:2px
  classDef uc fill:#e8e1ff,stroke:#6d4aff,color:#1d1252,stroke-width:2px
  classDef sql fill:#dbeafe,stroke:#1f6feb,color:#0b2a5b,stroke-width:2px
  classDef ai fill:#ffe0f0,stroke:#d6247f,color:#4a0a2a,stroke-width:2px
  classDef bi fill:#fff1c2,stroke:#c79100,color:#3d2c00,stroke-width:2px
  classDef plat fill:#e5e9f0,stroke:#475569,color:#111827,stroke-width:2px
  classDef ext fill:#f3f4f6,stroke:#6b7280,color:#111827,stroke-dasharray:5 4

  subgraph LEGEND["Colour key"]
    direction LR
    K1["Databricks Apps"]:::app
    K2["Lakebase"]:::lakebase
    K3["Unity Catalog<br/>and Lakehouse"]:::uc
    K4["SQL Warehouse"]:::sql
    K5["Model Serving (AI)"]:::ai
    K6["AI/BI Dashboards"]:::bi
    K7["Platform services"]:::plat
    K8["Not Databricks"]:::ext
  end

  B["<b>Browser</b><br/>React app, 8 roles<br/>Developer, RR Team, Privacy, TOPs,<br/>RR Manager, PDM, Data Engineer, Admin"]:::user

  subgraph DBX["Databricks workspace"]
    PROXY["<b>Apps front door</b><br/>workspace sign-in in front of both apps"]:::plat

    subgraph COMPUTE["Databricks Apps: where the code runs"]
      PORTAL["<b>rr-portal</b><br/>Node + Hono API, serves the React build<br/>own login: a signed token per role<br/>row-level security on every request"]:::app
      AGENT["<b>rr-agent</b><br/>Python FastAPI + LangGraph<br/>draft cards, chat, validation, summaries"]:::app
    end

    subgraph LB["Lakebase: managed Postgres, the system of record"]
      PG[("<b>rr_portal schema</b><br/>66 tables and views<br/>RRs, review stages, flags, chat,<br/>notifications, files, use cases, ARBs,<br/>deployment steps")]:::lakebase
      CK[("<b>Draft checkpoints</b><br/>where each AI draft stands")]:::lakebase
    end

    LLM["<b>Model Serving</b><br/>Llama 3.3 70B"]:::ai

    subgraph LH["Lakehouse on Unity Catalog: catalog rr_analytics, files in S3"]
      BR["<b>Bronze</b><br/>every change to every table<br/>about 15 seconds behind"]:::uc
      SI["<b>Silver</b> (views)<br/>latest version of each row<br/>emails and passwords dropped"]:::uc
      GO["<b>Gold</b> (views)<br/>fact_rr, fact_stage_status, dimensions<br/>ready for dashboards"]:::uc
    end

    WH["<b>SQL Warehouse</b><br/>serverless"]:::sql

    subgraph BI["AI/BI Dashboards, published"]
      D1["<b>RR Analytics v2</b><br/>Super Admin, all pages"]:::bi
      D2["<b>RR Analytics, RR Manager</b><br/>3 pages: Overview, Teams, After deployment"]:::bi
    end

    subgraph PLAT["Platform services"]
      SEC["<b>Secret scope</b><br/>token key, database password"]:::plat
      SP["<b>Service principals</b><br/>one per app, OAuth, no static keys"]:::plat
      BUN["<b>Asset bundle</b><br/>databricks.yml deploys both apps"]:::plat
    end
  end

  GH["<b>Deploy</b><br/>GitHub Actions on main,<br/>or the Databricks CLI from a laptop"]:::ext

  B -- "1 every screen calls the API" --> PROXY --> PORTAL
  PORTAL -- "2 reads and writes<br/>row-level security" --> PG
  PORTAL -- "3 AI requests, app to app<br/>with the user's token" --> AGENT
  AGENT -- "4 prompts" --> LLM
  AGENT -- "5 saves draft progress" --> CK
  AGENT -- "5 duplicate-RR check" --> PG
  AGENT -- "6 finds related tables" --> WH
  PG -- "7 change feed" --> BR
  BR --> SI --> GO
  GO -- "8 queried by" --> WH
  WH -- "9 serves" --> D1
  WH --> D2
  PORTAL -- "10 demo RR table<br/>on Admin Overview" --> WH
  B -- "11 embedded on the Analytics page" --> D1
  B --> D2
  GH -- "12 build and deploy" --> BUN
  BUN --> PORTAL
  BUN --> AGENT

  SEC -.-> PORTAL
  SEC -.-> AGENT
  SP -.-> PORTAL
  SP -.-> AGENT
```

## Key points, matching the numbers on the arrows

1. **One front door.** Every browser request goes through the Databricks Apps proxy, which signs people in with their workspace identity. The portal then applies its own login. Each person gets a signed token for their role, and the API refuses anything that role may not do.
2. **One database for everything operational.** The portal reads and writes Lakebase, a managed Postgres. A row-level security rule runs on every request, so people only see the RRs they are allowed to. Files shared in chat and the RR Document attachments are stored here too.
3. **The AI is a separate app.** The portal calls `rr-agent` app to app and passes the person's token along, so the agent knows who is asking. The agent cannot be called from outside the workspace without a login.
4. **The model is a Databricks endpoint.** Llama 3.3 70B on Model Serving writes the draft cards, chat replies and validation findings. The app's own service principal signs the calls, so there are no static keys.
5. **Drafts survive restarts.** LangGraph keeps its progress in Lakebase, so an AI draft can continue after a page reload or an agent restart. The agent also checks for duplicate RRs directly in Lakebase.
6. **Related-table search** goes through the SQL Warehouse into Unity Catalog, so the assistant can suggest tables that already exist.
7. **Analytics are built from the same data.** Lakebase's change feed copies every change into the Bronze layer in Unity Catalog, about 15 seconds behind.
8. **Bronze, Silver, Gold are views.** Silver keeps the latest version of each row and drops emails and passwords. Gold gives business-ready facts and dimensions.
9. **Two dashboards, by role.** A published dashboard shows every page it has, so the Super Admin and the RR Manager each get their own dashboard. The server decides which one a role is given.
10. **The Admin Overview demo table** reads the Gold layer through the SQL Warehouse, using the portal's service principal.
11. **Dashboards are embedded** in the portal's Analytics page, with an "Open in Databricks" link as the fallback.
12. **Deployment.** An asset bundle describes both apps. GitHub Actions deploys it when `main` changes, and the same bundle can be deployed from a laptop with the CLI.

Dotted lines are platform services: secrets (the token key and the database password) and one service principal per app.

## What is not shown on purpose

- **Single sign-on to the portal's roles.** The free tier doesn't allow it, so the eight roles are the portal's own accounts.
- **Vector Search, an AI gateway and native charts.** Planned or only partly built, and not part of what runs today.
