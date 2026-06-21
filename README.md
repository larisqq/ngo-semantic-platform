# NGO Semantic Platform

A semantic web platform connecting Erasmus+ NGOs, projects, and participants — combining REST, GraphQL, and RDF/SPARQL data sources behind a single AI-powered proxy.

Built as a university project for the Semantic Web course at Babes-Bolyai University.

## Overview

The platform lets a user describe what they want in plain English (e.g. _"show NGOs from Germany"_). A local LLM (via Ollama) interprets the request, selects the correct data operation, and the result is summarized back in natural language alongside the raw data.

```
User (natural language)
        |
   Front-end (HTML/JS)
        |
   MCP Proxy (Node.js/Express)
        |
   LLM (Ollama) selects the right tool + extracts parameters
        |
   ┌───────────────┬──────────────────┬─────────────────┐
   |               |                  |
JSON-Server   GraphQL-Server       RDF4J
(REST)        (GraphQL)            (SPARQL)
Organisations  Projects            Organizations
Coordinators   Participants        Events (Schema.org)
        |               |                  |
   └───────────────┴──────────────────┴─────────────────┘
                        |
        Result sent back to LLM for final natural-language answer
                        |
                Displayed in the front-end
```

## Data sources

| Server              | Port | Type                | Entities                     | Relationship                         |
| ------------------- | ---- | ------------------- | ---------------------------- | ------------------------------------ |
| JSON-Server         | 4000 | REST                | Organisations / Coordinators | one organisation → many coordinators |
| JSON-GraphQL-Server | 3000 | GraphQL             | Projects / Participants      | one project → many participants      |
| RDF4J               | 8080 | SPARQL (Schema.org) | Organizations / Events       | one organization → many events       |

The RDF dataset uses 100% [Schema.org](https://schema.org) vocabulary (`schema:Organization`, `schema:Event`, `schema:organizer`, etc.).

## Features

- Natural language assistant (LLM tool-selection + parameter extraction)
- Read operations with filtering on all three data sources
- Write operations on all three data sources
- Final answers composed in natural language by the LLM (not raw JSON)
- SPARQL queries against an RDF4J semantic repository

## Tech stack

- **Backend / Proxy:** Node.js, Express, Axios
- **Frontend:** HTML, vanilla JavaScript
- **AI:** Ollama (local LLM), model `qwen2.5`
- **Data:** JSON-Server, JSON-GraphQL-Server, RDF4J (Turtle/SPARQL)

## Project structure

```
ngo-semantic-platform/
├── mcp-proxy/
│   └── server.js
├── frontend/
│   ├── index.html
│   └── script.js
└── data/
    ├── json-server/
    │   └── db.json
    ├── graphql/
    │   └── db-graphql.json
    └── rdf4j/
        └── erasmus.ttl
```

## Setup

### Prerequisites

- [Node.js](https://nodejs.org)
- [Ollama](https://ollama.com) with a pulled model (e.g. `ollama pull qwen2.5`)
- RDF4J server running locally with a repository named `grafexamen`

### 1. Start the data servers

```bash
npx json-server --watch data/json-server/db.json --port 4000
npx json-graphql-server data/graphql/db-graphql.json --port 3000
```

Start RDF4J (e.g. via Docker) and load `data/rdf4j/erasmus.ttl` into the `grafexamen` repository through the RDF4J Workbench.

### 2. Start Ollama

```bash
ollama pull qwen2.5
ollama serve
```

### 3. Start the proxy

```bash
cd mcp-proxy
npm install
node server.js
```

### 4. Open the front-end

Open `frontend/index.html` in a browser (or serve it with any static server).

## Example requests for the assistant

- `show ngos from romania`
- `show projects about Sustainability`
- `show semantic rdf projects from Germany`

## License
