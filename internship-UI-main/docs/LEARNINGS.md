## Document Control

| Field | Value |
|---|---|
| Document title | AI Agents, Multi-Agent Systems & Databricks: Consolidated Learning Notes |
| Document type | Personal learning notes (consolidated) |
| Classification | Internal / personal |
| Status | Consolidates three source note documents as of 2026-07-16; not re-derived from any live system |
| Sources | (1) Databricks Academy's *AI Agent Fundamentals* course notes, including hands-on workspace exercises; (2) *Designing Multi-Agent Systems* reading notes (Ch. 2–5, 9); (3) Jio internship *Intro to AI* training notes |
| Consolidation approach | The three sources cover overlapping ground (agent definitions, ReAct, tool calling, memory, MCP, orchestration). Each concept is written up **once**, in whichever source treated it most completely, with material from the other sources folded in rather than repeated. Source-specific practical material (Databricks hands-on steps, the Jio networking aside) is kept separate since it doesn't generalize. |
| Scope note | This is a study aid, not a specification, so it will not track a live product or team. Gaps in the underlying source notes (skipped subsections, mid-course stopping points) are preserved and called out in §21 rather than silently smoothed over. |

### Revision History

| Version | Date | Change |
|---|---|---|
| 1.0 | 2026-07-16 | Initial consolidation of the three source note documents |

---

## Table of Contents

1. [Introduction](#1-introduction)
2. [Foundations: The AI Stack and Agentic vs.\ Traditional AI](#2-foundations-the-ai-stack-and-agentic-vs-traditional-ai)
3. [What Is an AI Agent?](#3-what-is-an-ai-agent)
4. [Taxonomy of Agent Designs](#4-taxonomy-of-agent-designs)
5. [Reasoning: How Agents Think Before They Act](#5-reasoning-how-agents-think-before-they-act)
6. [Tools & Tool Calling](#6-tools--tool-calling)
7. [Memory, RAG & Vector Search](#7-memory-rag--vector-search)
8. [Context Engineering](#8-context-engineering)
9. [Building an Agent: Architecture & Execution](#9-building-an-agent-architecture--execution)
10. [Multi-Agent System Structures](#10-multi-agent-system-structures)
11. [Orchestration Patterns](#11-orchestration-patterns)
12. [Orchestration as an Operational Discipline](#12-orchestration-as-an-operational-discipline)
13. [Interoperability Protocols](#13-interoperability-protocols)
14. [UX Design Principles for Multi-Agent Systems](#14-ux-design-principles-for-multi-agent-systems)
15. [Frameworks & Platforms Landscape](#15-frameworks--platforms-landscape)
16. [Databricks as an Agentic Data Platform](#16-databricks-as-an-agentic-data-platform)
17. [Hands-On Reference: Databricks Workflow](#17-hands-on-reference-databricks-workflow)
18. [Hands-On Reference: Agent Code Patterns](#18-hands-on-reference-agent-code-patterns)
19. [General Software Engineering Principles](#19-general-software-engineering-principles)
20. [Adjacent Note: Spine-Leaf Network Architecture](#20-adjacent-note-spine-leaf-network-architecture)
21. [Open Items & Where These Notes Leave Off](#21-open-items--where-these-notes-leave-off)

---

## 1. Introduction

These notes consolidate three separate learning threads (a Databricks Academy course on AI agents, a chapter-by-chapter read of *Designing Multi-Agent Systems*, and a Jio internship "Intro to AI" training deck) into a single document. All three cover the same core territory (what an agent is, how it reasons, how it uses tools and memory, how multiple agents coordinate) from different angles: Databricks from a platform/hands-on angle, the book from an implementation-pattern angle, and the Jio material from a first-principles/PEAS-agent angle. Rather than reproduce three overlapping glossaries, each concept below is defined once and annotated with the extra nuance each source added.

Two practical, source-specific threads that don't generalize are kept separate: Databricks' concrete platform mechanics (catalogs, Delta tables, Vector Search UI steps; see §17) and a one-off Jio networking aside on spine-leaf architecture (§20). Section 21 lists the points where the original notes were explicitly left unfinished, so that gap isn't lost in the merge.

---

## 2. Foundations: The AI Stack and Agentic vs. Traditional AI

### 2.1 The nesting of terms

Each layer below is a subset of the one above it:

- **AI**: the study of agents that perceive their environment and act to maximize their chance of achieving their goals; the broader science of building machines that use computer science and data to solve problems.
- **Machine Learning (ML)**: systems that learn and adapt from experience without being explicitly programmed for each case.
- **Deep Learning (DL)**: an ML technique that layers algorithms and computing units ("neurons") into artificial neural networks loosely modeled on the brain.
- **Generative AI**: foundation models that create original content and adapt output to user input, e.g. to give personalized recommendations.

The **Turing Test** is the classic bar for "intelligent": a computer deserves the label if it can convince a human interrogator that it, too, is human.

### 2.2 ANI / AGI / ASI

| Level | Definition |
|---|---|
| ANI (Artificial Narrow Intelligence) | Designed to perform specific tasks |
| AGI (Artificial General Intelligence) | Behaves in a human-like way across *all* tasks |
| ASI (Artificial Super Intelligence) | Smarter than humans |

### 2.3 Traditional AI vs. Agentic AI

| | Traditional AI | Agentic AI |
|---|---|---|
| Autonomy | Follows rules, no autonomy | Independent goal-setting and action |
| Adaptability | Limited | Learns and adjusts continuously |
| Initiative | Waits for input | Predicts and acts proactively |
| Guidance | Requires step-by-step instruction | Self-directed execution |

**Agentic AI is the framework; AI agents are the building blocks inside it.** Agentic AI is the broader strategy of solving problems with limited supervision; an AI agent is the specific component that carries out tasks within that strategy with a degree of autonomy. When people say "Agentic AI" they usually mean a **multi-agent system**: several specialized agents collaborating, peer-reviewing each other, and executing workflows without constant human hand-holding (§10–§12).

---

## 3. What Is an AI Agent?

Two framings of the same idea, from the Databricks and Jio material respectively, converge on one definition:

> An AI agent is an intelligent application that uses an AI model and other tools to iteratively plan and execute a sequence of actions to complete a complex task, automating work a human previously had to do by hand. It does this by prompting an LLM to reason about which data, APIs, or other agents are needed to respond effectively to a request.

More formally (the classical agent-theory framing): an agent is anything that **perceives** its environment through sensors and **acts** on it through actuators, via an agent function that maps a sequence of percepts to an action. A **percept** is a single perceptual input at one instant; a **performance measure** is the criterion for judging how well the agent is doing, and should be defined in terms of the goal you actually want achieved in the environment, not in terms of how you imagine the agent should behave.

**Agent ROI** is typically measured in "# of human hours saved."

### 3.1 The four capabilities that separate an agent from a plain model

1. **Reason**: synthesize new information via deductive (general to specific, always true), inductive (specific to general, probable), or abductive reasoning (observations to best explanation, plausible), using a generative model or a custom processing function.
2. **Act**: take concrete action by executing code, calling an API, or interacting with an external system.
3. **Communicate**: understand and produce natural language.
4. **Adapt**: change approach based on feedback, changing conditions, or new information.

An agent is described by five variables: foundation **model** (m, the reasoning engine), **objective** (o, the goal it's focused on), **environment** (e, the situation it operates in), **perception** (x, input from its surroundings), and **output/action** (y, its response). It runs an iterative perception to action loop until the task resolves, enabled by three core components (**model**, **tools**, and **memory**), covered in §5–§7.

**Agents vs. models:** a model excels at text processing/analysis/generation from its training data alone; an agent can additionally *take actions*, use tools, and adapt behavior based on results.

### 3.2 Rational agents & task-environment specification (PEAS)

A **rational agent** strives to take the action expected (not guaranteed) to maximize its performance measure, given the evidence in its percept sequence and its built-in knowledge. Rational agents are **not omniscient** (they only know what their sensors report) and **not clairvoyant** (they may lack knowledge of how the environment evolves), but they do explore, learn, and act autonomously beyond their initial programming.

Designing a rational agent starts with specifying its **task environment** using the **PEAS** framework:

- **P**erformance measure: how success is evaluated
- **E**nvironment: everything the agent interacts with
- **A**ctuators: how it acts on the environment
- **S**ensors: how it perceives the environment

### 3.3 Where agent components fit in a broader AI system

- **AI systems**: any software using ML models to function.
- **Compound AI systems**: systems that call out to external components (databases, search engines, APIs) for a more reliable, factual output.
- **Agentic AI**: the strategy/environment orchestrating agent workers; usually synonymous with multi-agent systems (§10).
- **AI agents**: the individual workers, each defined by the four capabilities above.

---

## 4. Taxonomy of Agent Designs

Classical agent-theory types and LLM-era execution patterns, in increasing order of sophistication:

| Type | How it decides | Strengths / limits |
|---|---|---|
| **Simple reflex agent** | Maps the current percept directly to an action via condition→action rules (`if condition then action`); no notion of goals or consequences | Fast, simple; fails on situations it wasn't programmed for. E.g. thermostats, traffic lights |
| **Model-based reflex agent** | Adds an internal model of the world, built from memory + current perception, so it can act sensibly in a changing environment (sense → model → decide → act) | Still limited by its fixed rule set; no advanced reasoning. E.g. a robot vacuum tracking which areas it has already cleaned |
| **Problem-solving / goal-based agent** | Adopts a goal, considers future actions and their desirability, and finds a *solution* (a sequence of actions leading to the goal) across four stages: goal definition, planning, action selection, execution | Often relies on preprogrammed strategies/decision trees for evaluating goals. E.g. robotics, autonomous vehicles |
| **Utility-based agent** | Uses a utility function to evaluate and pick the action that maximizes overall benefit, balancing competing objectives | Effective in dynamic, complex environments; an accurate utility function is hard to construct |
| **Learning agent** | Adds new experience to an initial knowledge base via four parts: **Learning** element (improves knowledge from percepts), **Critic** (feedback on whether performance meets standard), **Performance** element (selects actions), **Problem generator** (proposes exploratory actions) | Can operate in previously-unfamiliar environments |
| **ReAct agent** (Reasoning + Acting) | Runs an iterative **thought → action → observation** loop, instructed to "think out loud" before each action, continuously folding new reasoning back into context | Handles complex, multi-step tasks; a form of chain-of-thought prompting (§5) applied at the agent-loop level |
| **ReWOO agent** (Reasoning WithOut Observation) | Plans upfront instead of depending on tool output to plan the next step, via three parts: **Planner** (anticipates next steps from the prompt), **Worker** (collects tool outputs), **Solver** (pairs the original plan with the tool outputs to produce the answer) | Cuts token usage and computational cost versus interleaved ReAct, at the cost of not being able to replan mid-task |

---

## 5. Reasoning: How Agents Think Before They Act

**Prompt engineering** is the practice of designing prompts to get the best response from a GenAI model for a given task. In increasing sophistication:

- **Zero-shot prompting**: ask a question, get a response, no examples given.
- **Multi-shot (few-shot) prompting**: zero-shot plus one or more worked examples of question → expected-answer format ("learning by example").
- **Chain-of-thought (CoT) prompting**: the model reasons step by step, breaking the problem into a coherent sequence of logical steps before answering.
- **ReAct** combines reasoning *and* action. The model alternates between a **Thought** (reflect on the problem and prior actions), an **Act** (pick a tool and its input), and an **Observe** step (evaluate the result and generate the next thought). This is the mechanism behind the ReAct agent type in §4.
- **Plan-and-Solve**: the model generates an explicit plan first, then executes and observes each step. Two roles: a **Planner** (reflects on the task, produces a step sequence) and an **Executor** (processes each plan step using tools and observations).
- **Reflexion**: converts a failed attempt into verbal feedback that's stored as episodic memory, so the next attempt can learn from it. Commonly paired with conversation-driven orchestration (§11.2).

---

## 6. Tools & Tool Calling

A **tool** is a specific function an AI model can invoke to perform a task in a single step; the model itself selects the tool's parameters. A **tool calling agent** (a.k.a. "function calling agent") is one that:

1. Reasons about which tool(s) to call,
2. Calls those tools,
3. Reasons about the tool output and either calls another tool or responds to the user.

Mechanically, tool calling is an application of **structured output**: the model generates a precisely-formatted request matching a predefined tool schema, and the surrounding application does the rest. The full request/response cycle has four steps: **define tools** (give the LLM function schemas) → **tool call** (LLM emits a structured request against a schema) → **tool execution** (the application runs the function) → **tool output** (result is fed back to the LLM for integration into the response).

### 6.1 Common tool categories

- **Structured data retrieval tools**: query structured sources like SQL tables.
- **Unstructured data retrieval tools**: query document collections for retrieval-augmented generation (§7).
- **Custom tools**: arbitrary custom code, e.g. a function that returns today's date.
- **Code interpreter tools**: let the agent run arbitrary code (e.g. Python).
- **External connection tools**: connect out to external services/APIs to fetch data or perform tasks.

Tools split broadly into **general-purpose** (broadly applicable across tasks) and **task-specific** (focused on one domain).

---

## 7. Memory, RAG & Vector Search

Memory is what turns a stateless model into something that can hold a conversation or learn across sessions.

- **Short-term memory**: recent conversational context, so responses stay coherent within a session. Fast and immediately available, but ephemeral: it's gone once the conversation ends. Typically an in-memory list or lightweight store.
- **Long-term memory**: persists across sessions, usually via retrieval-augmented generation (RAG) against a knowledge base or vector embeddings.
- Memory can be **application-managed** (the developer decides what's stored/retrieved) or **agent-managed** (the agent itself decides what to store, when to retrieve, and how to organize it, via explicit tool calls).
- More sophisticated variants: **vector-based semantic memory** (embeddings + similarity search for contextually relevant memories) and **graph-based knowledge memory** (facts stored as entities and relationships). Selection can be manual or automated (frequency-based heuristics, importance scoring, novelty detection).

### 7.1 Retrieval-Augmented Generation (RAG)

RAG retrieves external knowledge at inference time and folds it into the prompt just before the model runs, rather than relying solely on what's baked into the weights. Three stages:

1. **Indexing**: convert source information into vectors via an encoder.
2. **Query**: convert the incoming question into a vector and retrieve the nearest matches.
3. **Augmentation**: add the retrieved context to the prompt before the model call.

Benefits over relying on the model's internal context alone: **scalability** (handles large knowledge volumes efficiently), **relevance** (dynamically retrieves what's pertinent), and **flexibility** (supports multiple data modalities).

Traditional (keyword) search matches exact terms; **vector search** finds semantically similar content: it understands intent, not just words. The similarity metric commonly used is **cosine similarity**: the cosine of the angle between two non-zero vectors, widely used in text analysis, document comparison, search, and recommendation systems (a smaller angular distance ⇒ higher similarity).

### 7.2 Vector search, concretely (Databricks terms)

- **Vector search endpoint**: the always-on service that hosts the search capability and handles incoming queries; one endpoint can serve multiple indexes.
- **Vector index**: the actual database of embeddings attached to an endpoint. Each row's text is converted to a vector and stored; the index stays in sync with its source table via **Change Data Feed** (§17); a query finds the closest matching vectors.

The concrete UI steps for standing one of these up are in §17.

---

## 8. Context Engineering

*"If the LLM is the CPU, then the context window is RAM."* Context engineering is the discipline of managing how context accumulates and evolves over an agent's run. External context (retrieved documents, tool results) is often more reliable than trying to cram everything into a finite context window; the useful things to load are the system prompt (role/instructions), message history, past tool calls, memory, and user preferences. Context can also be **injected** (pre-populate an agent with prior conversation), used for **state restoration** (reload serialized agent state), or shared across agents during **orchestration** (§11–§12).

### 8.1 Context rot and context explosion

- **Context rot**: as token count grows, the model's ability to accurately recall information *decreases*; degradation typically starts becoming noticeable around ~32K tokens.
- **Context explosion**: context grows rapidly during agent execution as tool results and intermediate reasoning accumulate.

### 8.2 Management strategies

- **Compaction (active pruning)**: periodically summarize and compress context to reclaim tokens. Too aggressive and you lose critical details; too conservative and you don't reclaim enough.
- **Active memory management**: the agent proactively manages what persists, treating memory as an external system it curates rather than a passive log that just grows.
- **Context isolation** is the *agents-as-tool* pattern: a specialized sub-agent operates in its own context bubble and returns only a condensed summary to the caller.
- **Tool result filtering**: not every tool output needs full representation in context; sometimes an aggregate statistic is enough.

---

## 9. Building an Agent: Architecture & Execution

An effective agent interface is **minimal yet complete**. The required parameters are identity (`name`), reasoning engine (`model`), permanent behavior (`instructions`), available actions (`tools`), and optional past context (`memory`). Optional parameters for more advanced agents: `temperature` (creativity level), `max_steps` (tool-use limit), `guardrails` (safety/rules), `output_schema` (force JSON/structured output).

### 9.1 Design principles for agent frameworks

- **Async-first architecture**: since LLM API calls take time, `async` lets the program do other work while waiting instead of blocking.
- **Event-based streaming**: gives users real-time progress and gives developers observability data for debugging a stuck tool-call loop.
- **Component serialization**: the ability to save/restore agent state (memory, tool state, workflow progress) as, e.g., JSON.
- **Graceful cancellation**: lets users cancel an in-flight agent task cleanly.
- **Abstract base classes with core behaviors**: a common template/interface that all agent implementations follow, with subclasses filling in specifics.
- **Streaming-first execution**: every agent implementation should support both a collecting mode (`run`) and a streaming mode (`run_stream`), typically via two abstract methods.

### 9.2 The agent execution loop

1. **Prepare context**: combine the task, instructions, memory, and conversation history.
2. **Call model**: send the assembled context to the LLM and get a response.
3. **Handle response**: either process a text response, or execute the requested tool call(s).
4. **Iterate**: if tools were called, fold the results back into context and repeat from step 2.
5. **Return**: produce the final response and update memory if applicable.

### 9.3 Cancellation

A `cancellation_token` parameter propagates through the execution loop: when `cancel()` is called, it stops LLM calls mid-stream, blocks new tool executions, and raises a clean exit error. Can be implemented via polling (works, but suboptimal) or via `AbortController`-style signals (preferred).

### 9.4 Structured output

Constrains the model to respond in a specific format (typically JSON), enforced via an `output_format`/`output_schema` parameter on the model client, usually implemented with a library like Pydantic. This is the same mechanism that underlies tool calling (§6).

### 9.5 Middleware

Middleware are functions/layers that intercept and process data as it flows between the user, the agent, and its tools:

- **Model call interception**: before `model_client.create()` runs, the request passes through the middleware chain.
- **Tool call interception**: before `tool.execute()` runs, the call passes through the middleware chain.
- Each middleware in the chain can inspect the operation, modify inputs/outputs, or short-circuit the chain entirely.

Common applications: **memory injection** (fetch relevant past context via RAG and prepend it before the LLM call), **guardrails** (check input/output for safety, policy violations, hallucination risk), **logging** (record every step for observability), **retry logic** (re-run a failed or low-quality tool call), **rate limiting / cost control**, and **audit & compliance** (mandatory decision logging in regulated industries).

For cross-cutting observability specifically, **OpenTelemetry** provides Gen-AI semantic conventions, a standard way to instrument LLM calls, tool executions, and agent workflows, so you get token consumption, performance, and debugging visibility "for free" via automatic instrumentation.

A skeleton implementation of these ideas is in §18.

---

## 10. Multi-Agent System Structures

A **single-agent architecture** is one AI system acting independently (perception → cognition → action → learning/adaptation), commonly used for chatbots and recommenders. Its cognitive layer can be rule-based (simple reflex), an ML model, or reinforcement learning. Tradeoffs: (+) simplicity, predictability, speed, cost; (−) limited scalability, rigidity, narrow applicability.

Within a single-agent system, work can still be layered: **high-level agents** formulate strategy and decompose tasks, **mid-level agents** turn broad goals into specific directives, and **low-level/sub-agents** execute specific directed tasks.

A **multi-agent system (MAS)** is multiple AI systems interacting, collaborating, and coordinating to reach shared goals via orchestration, typically reserved for complex tasks needing planning, diverse expertise, extensive context, or adaptation. This follows the same separation-of-concerns logic as software design (§19): split the problem across specialized agents instead of one god-agent. Tradeoffs: (+) autonomous, proactive, specialized, adaptable, intuitive; (−) agent malfunctions, coordination complexity, unpredictable emergent behavior.

### 10.1 Hierarchy shapes

| Shape | Description |
|---|---|
| **Vertical** | Higher-level agents oversee and direct lower-level agents (a "chief programmer" model). (+) ideal for sequential workflows, the leader keeps everyone aligned. (−) leader reliance can bottleneck progress, and leader failure is a single point of failure. |
| **Horizontal** | No hierarchy; agents operate as peers, communicating and coordinating as needed (an "egoless" model). (+) dynamic problem-solving, parallelism. (−) coordination overhead, slower decisions. |
| **Hybrid** | Combines vertical and horizontal elements to use the strengths of each in complex environments. |
| **Holonic** | An entity that cannot function without its constituent parts (recursive composition of agents-within-agents). |
| **Coalition** | Agents temporarily unite to boost utility/performance, then disband once the shared goal is met. |
| **Teams** | Agents cooperate on an ongoing basis and depend on one another, usually more hierarchical than a coalition. |

Two concrete architecture write-ups worth calling out directly:

- **Vertical architecture**: a leader agent oversees subtasks and decisions through a centralized communication channel, with agents reporting back to the leader; typically used for workflow automation.
- **Horizontal architecture**: a peer-collaboration model where agents work as decentralized equals, typically used for brainstorming and open-ended problem solving.

### 10.2 Collaboration strategies

- **Rule-based**: interactions tightly governed by fixed rules. Best for highly structured, consistency-critical tasks; limits adaptability/scalability.
- **Role-based**: agents given specific functions, giving good separation of concerns (cohesive, low coupling); can be inflexible and hard to integrate.
- **Model-based**: agents build internal models to plan their actions collaboratively. Very flexible, but high complexity and compute cost.

### 10.3 Emergent MAS behaviours

Borrowed from swarm/flocking theory: **separation** (avoid colliding with nearby agents), **alignment** (match the velocity/pace of nearby agents), **cohesion** (stay close to other agents). **Swarming** is the emergent self-organization and aggregation of decentralized agents, useful because it lets a human operator manage a swarm at lower computational cost and with more reliability than micromanaging each agent.

MAS as a whole exhibits a **jagged frontier of reliability**: it can handle sophisticated tasks while sometimes failing at seemingly trivial ones, which is precisely why trust/transparency UX matters (§14).

---

## 11. Orchestration Patterns

**Orchestration patterns** describe *how* multiple agents' execution is sequenced. They split into two families.

### 11.1 Workflow patterns (developer defines the execution path explicitly)

Built from **nodes** (a computational unit with defined inputs, optionally its own internal state, communicating via output and/or shared state) and **edges** (connections defining control flow between nodes).

| Pattern | Shape | Notes |
|---|---|---|
| **Sequential** | `A → B → C` | Each node's output feeds the next. Good for debugging and predictable cost; unchecked errors can propagate down the chain. |
| **Conditional** | `X ? B : C` | Logic-based edges pick the next node. High flexibility; watch for edge cases the conditions don't cover. |
| **Parallel** | `A → B & C & D → E` | Concurrent execution of independent tasks as a DAG, with a fan-out phase (split work) and a fan-in phase (combine results). Faster; watch for race conditions on shared resources and fan-in coordination overhead. |

### 11.2 Autonomous patterns (the AI model drives orchestration at runtime)

| Pattern | Shape | Notes |
|---|---|---|
| **Plan-based orchestration** | A single "project manager" agent (Planner) assigns Steps A/B/C to Agents 1/2/3 | Orchestrator holds the explicit task plan, dependencies, and state; it sees all context while sub-agents see only what's relevant; work assignment is explicit and centralized. Maps onto the *vertical* hierarchy shape (§10.1). |
| **Handoff pattern** | `A --[handoff]--> B --[delegates]--> C` | Agents operate with only local knowledge of their peers, achieving coordination through peer-to-peer delegation; decisions and state are passed explicitly at each handoff. |
| **Conversation-driven (group chat)** | All agents append to one shared conversation | Turn-taking (the mechanism for sequencing contributions) needs minimal orchestration logic; performance improves automatically as the underlying models get better. Token usage grows linearly with conversation length, risking context-window overflow (§8). Two sub-variants: **round-robin** (agents take turns in a fixed, repeating order until a termination condition is met) and **AI-driven** (an LLM picks who goes next based on conversation context). Both naturally support **ReAct** (§5) and **Reflexion** loops. |

A second, complementary catalog of named patterns (from a systems-design lens rather than a graph-implementation lens) maps directly onto the above:

| Named pattern | Use when | Maps to |
|---|---|---|
| Multi-agent sequential pattern | Fixed sequence of operations, output of one feeds the next | Sequential workflow |
| Multi-agent parallel pattern | Independent tasks executed simultaneously | Parallel workflow |
| Multi-agent iterative refinement pattern | Open-ended task needing progressive improvement over multiple passes | Conversation-driven + Reflexion |
| Single-agent pattern using external tools | Simplest dynamic case: one agent, tool calling, no multi-agent coordination needed | n/a |
| Multi-agent coordinator pattern | Dynamic routing to specialized sub-agents; high latency, high cost | Plan-based orchestration |
| Multi-agent hierarchical task decomposition pattern | Complex task needing multi-level model orchestration | Vertical hierarchy |
| Multi-agent swarm pattern | Needs collaborative debate and iterative refinement across specialized agents | Conversation-driven, horizontal |
| Multi-agent loop pattern | Needs monitoring/polling until an exit condition is met | ReAct-style iteration |
| Multi-agent review-and-critique pattern | Each task requires a validation step before completion | Reflexion |

### 11.3 Selecting a pattern

| Signal | Favors |
|---|---|
| Well-defined, repeatable process | Workflow patterns |
| Dynamic, exploratory task | Autonomous / conversation-driven patterns |
| Complex planning required | Plan-based orchestration |
| Domain expertise required | Handoff patterns |
| High predictability required | Workflow patterns |
| High autonomy required | AI-driven conversation |
| Resource-constrained | Handoff patterns (minimal coordination overhead) |
| Scalability a concern | Parallel workflows / handoff patterns |
| Limited developer resources | Workflow patterns |
| Need to prototype fast | Conversation-driven patterns |
| Human oversight required | Any pattern, plus human delegation (below) |

### 11.4 Task management

- **Termination patterns** (prevent infinite loops / runaway cost): **budget-based** (time, cost, or iteration limits), **semantic** (LLM reasoning detects task completion), **external signals** (human intervention or an API-triggered stop).
- **Human delegation patterns**: **LLM-based** (the agent itself reasons about when to escalate) or **rule-based** (explicit code triggers, e.g. auto-escalate any financial transaction over $10,000).

---

## 12. Orchestration as an Operational Discipline

Where §11 is about *what pattern connects the agents*, this section is about *how orchestration is run and governed* end-to-end.

**Agent orchestration** is the process of coordinating multiple specialized agents within one system to efficiently hit a shared objective: a network of task-specific agents automating a complex workflow together, functioning like a digital symphony where the orchestrator synchronizes each specialist. It optimizes workflows, reduces errors, and improves interoperability.

### 12.1 Orchestration types

| Type | Description |
|---|---|
| Centralized | A single orchestrator agent acts as the "brain" |
| Decentralized | Agents make independent decisions or reach consensus as a group |
| Hierarchical | Higher-level orchestrator agents oversee and manage lower-level agents |
| Federated | Agents work together without fully sharing data or ceding control of their own systems |

### 12.2 Orchestration steps

1. Assessment and planning *(human-driven)*
2. Selection of specialized agents *(human-driven)*
3. Orchestration framework implementation *(human-driven)*
4. Agent selection and assignment *(orchestrator-driven)*
5. Workflow coordination and execution *(orchestrator-driven)*
6. Data sharing and context management *(orchestrator-driven)*
7. Continuous optimization and learning *(orchestrator + human-driven)*

### 12.3 Agent Control Plane

The system that deploys, operates, monitors, and governs agents across an organization; it is the operational counterpart to the orchestration patterns in §11. It introduces shared standards, coordination, and oversight, with key capabilities spanning access control, an agent/tool registry, execution + lifecycle management, policy enforcement, request routing, state management, and telemetry.

---

## 13. Interoperability Protocols

Where §12's Control Plane governs an organization's *own* fleet of agents, these protocols standardize how agents talk to each other and to tools *across* organizational/framework boundaries.

- **Model Context Protocol (MCP)**: introduced by Anthropic. Standardizes how context, tools, and data are structured and passed into a model during a single interaction (i.e., it governs how one model processes one specific request), by converting everything into JSON-RPC format. MCP is a standardized integration layer for agents accessing tools; it **complements** agent orchestration frameworks rather than replacing them: it does not decide *when* a tool is called or *why*, only *how* the call is structured.
  - **MCP host**: the AI application that receives the user's request and seeks context via MCP (e.g. Claude Desktop).
  - **MCP client**: converts the user's request into the structured format the protocol expects.
  - **MCP server**: supplies context to the LLM by turning the request into concrete server-side actions.
- **Agent Communication Protocol (ACP)**: standardizes how agents *operate and communicate with one another*, using REST over standard HTTP conventions, which makes it straightforward to slot into production systems.
- **Agent2Agent (A2A)**: a client-server model with a three-step workflow: discovery, authentication, communication.

---

## 14. UX Design Principles for Multi-Agent Systems

MAS represents a shift from *interface* design to **delegation** design, built on three properties: **autonomy** (deciding its own actions), **consequences** (real-world impact of its decisions), and **duration** (long-running coordination across systems). Four design principles follow, each with a lighter-weight strategy for end users and a deeper one for developers/power users:

| Principle | End-user strategies | Developer / power-user strategies |
|---|---|---|
| **Interruptability**: let users pause, resume, or cancel agent actions | Simple start/stop controls, smart resume, gentle interruption, save progress | Granular agent control, coordination-state management, pattern switching, conflict-resolution intervention |
| **Capability discovery**: help users understand what the agents can actually do | Capability presets (concrete examples of tasks the system handles well), guided task suggestions, progressive disclosure of advanced features, success-probability indicators | Multi-agent architecture transparency, tool/capability mapping (docs), explicit capability boundaries (when human intervention is needed) |
| **Observability & provenance**: let users trace what an agent did and why | Real-time activity streaming, simple progress narratives, outcome attribution, trust/confidence indicators | Detailed coordination visualization, attribution debugging, conflict-resolution logs, multi-agent activity traces |
| **Cost-aware delegation**: communicate the cost of agent actions and let users opt in/out | Simple cost communication, a three-tier approval system by cost, one-click settings, impact previews | Detailed cost models, custom threshold configuration, delegation-pattern controls |

This ties directly back to the **jagged frontier of reliability** noted in §10.3: because MAS can nail a hard task and flub an easy one, these UX principles exist specifically to build calibrated trust rather than blind trust.

---

## 15. Frameworks & Platforms Landscape

### 15.1 LangChain vs. LangGraph

**LangChain** is a Python framework for building LLM-powered applications: it integrates LLMs (e.g. OpenAI's GPT family), builds **chains** (sequences of prompt → reasoning → output operations), manages memory across turns, and connects to external tools (APIs, databases, retrievers).

**LangGraph** is a companion framework for building more complex, *non-linear* workflows as explicit graphs: it defines a **node** per logical step (classify, generate, refine, ...), handles stateful data flow across the graph, and lets you visualize the whole workflow.

Advantages of building on LangChain + LangGraph together: **persistent memory** within a session, **modular design** (each logical step is its own node), **visual workflows** (easy to debug via the graph diagram), **extensibility** (add nodes for APIs/retrieval/decisioning later), **natural conversation** (uses history for coherent dialogue), and **no knowledge base required** to get started (pure LLM reasoning + prompt context).

### 15.2 Other frameworks, platforms & protocols

| Name | Category | Notes |
|---|---|---|
| AutoGen | Framework | Open-source, Microsoft-maintained, built for scalable multi-agent systems |
| BabyAGI | Framework | Experimental open-source agentic framework (Yohei Nakajima) |
| ChatDev | Framework | Simulates a virtual software company with agents in distinct organizational roles; a testbed for studying collective intelligence |
| CrewAI | Framework | Python-based, open-source, optimized for multi-agent workflows; works with any open-source LLM or API |
| LangFlow | Framework | Low-code/no-code, drag-and-drop GUI built on top of the LangChain ecosystem |
| MetaGPT | Framework | Each agent acts as an "employee" following a strictly specialized workflow |
| AutoGPT | Platform | Open-source, originally built to plug OpenAI's GPT models into agentic workflows |
| BeeAI | Platform | First open-source platform built on ACP (§13); enables cross-framework agent communication |
| IBM watsonx Orchestrate | Framework + platform | Framework-agnostic end-to-end platform for building, deploying, and coordinating agents enterprise-wide; ships prebuilt agents for common workplace tasks |

Databricks' own agent surface (Databricks Assistant, customer-support agent, sales agent, all backed by **Mosaic AI**) is covered in §16 alongside the rest of the platform, rather than duplicated in this table.

---

## 16. Databricks as an Agentic Data Platform

### 16.1 The problem Databricks positions itself against

Companies want AI-driven transformation to improve the business and customer experience, but most AI projects never reach production, largely because the underlying data estate is fragmented: a complexity nightmare of duplicative platforms, high cost, and proprietary formats, where it's hard to maintain a single source of truth for the business and for compliance.

### 16.2 Data warehouses vs. data lakes vs. lakehouses

| | Data warehouse | Data lake | Lakehouse |
|---|---|---|---|
| What it is | Structured repository aggregating multiple sources into one organized store | Semi-structured repository for vast amounts of raw data in its original format | Built on a data lake, but layers in the data-management structures of a warehouse |
| Strength | Single source of truth for BI/analytics; data is cleaned, transformed, integrated for querying | Cheap storage of any data type; raw + structured data side by side | Stores any data type together on cheap, open, cloud storage (no vendor lock-in) |
| Weakness | No support for unstructured data; poor fit for data science/AI; expensive to scale; often closed/proprietary formats | Data is often unvalidated and dirty, unusable for BI as-is; complex to set up; a warehouse is *still* needed alongside it, and syncing between the two causes duplication and fragmented governance | n/a |

A well-architected lakehouse is the foundation for a **data intelligence platform**, and should provide operational excellence, security, reliability, performance efficiency, and cost optimization; Databricks adds data governance plus interoperability/usability on top of that baseline.

### 16.3 Data Intelligence & governance

**Data Intelligence** is the use of AI systems (both generative and traditional) to learn, understand, and reason over an organization's data, learning from every data signal (queries, dashboards, documentation, catalogs, etc.) to enable custom AI applications. Databricks frames its value proposition as *unified data architecture and governance* + *AI tuned to your business*.

**Governance** spans data cataloging, classification, entitlement auditing, discovery, sharing, lineage, security, and quality. **Unity Catalog** is Databricks' unification layer for all of this: a single Catalog Explorer for capability and governance across every asset. It sits at the top of a three-level hierarchy: **catalog** (top-level container) → schema → table/volume, and can auto-generate column and schema descriptions to improve discoverability and semantic understanding (good for documentation quality).

### 16.4 Databricks architecture pipeline

`Data sources → ingest → transform → query → visualise → serve → external apps`

- **Ingestion**: importing, processing, and storing data from various sources.
- **Transformation**: converting raw data into usable datasets via deduplication, refining, and integration.
- **Querying**: defining a query against a source to extract insight.
- **Visualization**: helping users understand complex insights visually.
- **Serving**: making data accessible to applications/users, typically via APIs or endpoints.
- **Storage**: sits underneath all of this, primarily on cloud object storage (AWS, Azure, GCP).

### 16.5 Databricks products

| Product | What it does |
|---|---|
| **Lakeflow** | Umbrella for **Connect** (securely ingest data into Databricks), **DLT** (Delta Live Tables, apply modern data-engineering practice through a single API), **Jobs** (unified orchestration for AI/data workloads, with fast production-issue fixes) |
| **Mosaic AI** | Deploys and manages ML models |
| **Databricks SQL** | AI-powered data-warehouse capabilities |
| **AI/BI** | Deep, natural-language-driven understanding of an organization's data, integrated with other BI tooling; includes **Dashboard** (build visuals from natural language) and **Genie** (natural-language Q&A over data) |
| **Databricks Compute** | Serverless, hands-off, auto-optimized compute managed by Databricks |
| **Databricks Workspace** | The shared space for all of the above work |

### 16.6 Databricks & AI agents specifically

Databricks' agent-facing products are **Databricks Assistant**, a **customer-support agent**, and a **sales agent**, all built on **Mosaic AI**, which is purpose-built to make creating and using LLMs easy. This is the platform-specific instance of the general agent concepts in §3–§9; the concepts transfer, and Databricks just supplies the model-serving, grounding (via Unity Catalog), and vector-search infrastructure to run them on (§16.3, §17).

---

## 17. Hands-On Reference: Databricks Workflow

Practical steps from the course's guided workspace exercise.

### 17.1 Workspace objects

- **Workspace → Create → Folder**: group related files together (supports breadcrumb navigation and drag-and-drop reorganization).
- **Workspace → Create → File**: creates a Python/Markdown file.
- **Workspace → Create → Notebook**: supports mixed code + text cells.

Before running anything: click the **environment** button in the right sidebar, confirm the base environment is **standard v4/v5**, and apply.

### 17.2 Catalog, schema, volume setup

```python
# Set python variables for catalog, schema, and volume names (change, if desired)
catalog_name = "dbacademy"
schema_name = "get_started_agents"
volume_name = "customer_service"

# Create the catalog, schema, and volume if they don't exist already
spark.sql(f"CREATE CATALOG IF NOT EXISTS {catalog_name}")
spark.sql(f"CREATE SCHEMA IF NOT EXISTS {catalog_name}.{schema_name}")
spark.sql(f"CREATE VOLUME IF NOT EXISTS {catalog_name}.{schema_name}.{volume_name}")
```

To get source files into a volume from the workspace: **⋮ near the data files → Download as → Zip source**, then **Catalog → volume → Upload to this volume**, and drop in the extracted folder.

### 17.3 Loading data into Delta tables

```python
def create_table(file_name):
    volume_file_path = f"/Volumes/{catalog_name}/{schema_name}/{volume_name}/..."
    df = (
        spark.read.format("csv")
        .option("header", "true")        # First row = column names
        .option("inferSchema", "true")   # Auto-detect data types
        .option("multiLine", "true")     # Handle text fields with newlines
        .option("escape", '"')           # Handle quotes inside quoted fields
        .load(volume_file_path)
        .write.mode("overwrite").format("delta").saveAsTable(table_name)
    )
```
Reads a CSV from a Databricks Volume and saves it as a Delta table in Unity Catalog.

```python
df = (
    spark.read.format("delta")
    .load(volume_file_path)             # Already a Delta file (not CSV)
    .write.mode("overwrite").format("delta").saveAsTable(table_name)
)
```
Loads a pre-built Delta file directly (no CSV parsing needed).

```sql
ALTER TABLE ... SET TBLPROPERTIES (delta.enableChangeDataFeed = true)
```
Turns on **Change Data Feed**, which tracks row-level inserts/updates/deletes, required for Databricks Vector Search to keep its index in sync when the underlying table changes (§7.2).

### 17.4 Standing up Vector Search

1. Right-click **Compute** in the left nav → **Open Link in New Tab**.
2. Click **Vector Search** in the top tab list → **Create endpoint** → name it (e.g. `vs_endpoint_1`) → **Confirm**.
3. **Create index** on the endpoint → select the source table (e.g. `dbacademy.get_started_agents.product_docs_indexed`) → **Next**.
4. Name the index (e.g. `product_docs_index`); select the **primary key** column (e.g. `product_id`); leave "Column to sync" blank to index every column.
5. Under **Embeddings**, choose **Use existing embedding column**; set the embedding vector column (e.g. `__db_indexed_doc_vector`) and embedding dimension (e.g. `1024`); pick the vector search endpoint from step 2; ensure sync mode is **Triggered**; **Create**.

### 17.5 AI Playground & evaluation

- **Playground** → select a model → **Add tools** → **UC function** → select the coded functions → type a prompt under "start typing" → **Get code** → **Get agent notebook** to export a working starting point.
- Agent quality can be evaluated using **MLflow's predefined LLM scorers**.

---

## 18. Hands-On Reference: Agent Code Patterns

### 18.1 An abstract base agent class

```python
class BaseAgent(ABC):  # abstract base class defining the core agent interface
    def __init__(
        self,
        name: str,
        instructions: str,
        model_client: 'BaseChatCompletionClient',
        tools: Optional[List] = None,
        memory: Optional['BaseMemory'] = None,
        context: Optional['AgentContext'] = None,
        middleware: Optional[List] = None,
        max_iterations: int = 10
    ):
        self.name = name
        self.instructions = instructions
        self.model_client = model_client
        # Process optional components with defaults
        self.tools = self._process_tools(tools or [])
        self.memory = memory
        self.context = context or AgentContext()
        self.middleware_chain = MiddlewareChain(middleware or [])

    @abstractmethod
    async def run(self): ...
    def run_stream(self): ...
```
This is the concrete shape of the "minimal yet complete" interface from §9, plus the streaming-first requirement from §9.1 (both `run` and `run_stream` on the same class) and the middleware chain from §9.5.

### 18.2 A minimal working agent (`picoagents`)

```python
import asyncio
from picoagents import Agent, OpenAIChatCompletionClient

def get_weather(location: str) -> str:
    """Get current weather for a given location."""
    return f"The current weather in {location} is sunny with a temperature of 25°C."

agent = Agent(
    name="assistant",
    description="Helpful assistant",
    instructions="You are helpful. Use tools where appropriate.",
    model_client=OpenAIChatCompletionClient(model="gpt-4.1-mini"),
    tools=[get_weather],
)

async def main():
    async for event in agent.run_stream("What's the weather like in New York?"):
        print(event)

asyncio.run(main())
```
`get_weather` here is a plain custom tool (§6.1); `agent.run_stream` is the streaming execution mode from §9.1.

### 18.3 Environment setup & API key hygiene

```bash
python3 -m venv multiagent_env
source multiagent_env/bin/activate
pip install picoagents
```

Never hardcode an API key. Insecure:

```python
from openai import OpenAI
client = OpenAI(api_key="sk-xxxxxxxx")  # exposes the key in source
```

Preferred, read it from the environment instead:

```python
from openai import OpenAI
client = OpenAI()  # reads OPENAI_API_KEY from the environment automatically
```

```bash
export OPENAI_API_KEY="sk-xxxxxxxx"          # set for this shell session
echo $OPENAI_API_KEY                          # verify it's set
echo 'export OPENAI_API_KEY="sk-xxxxxxxx"' >> ~/.zshrc && source ~/.zshrc   # persist it
```

### 18.4 Typed dictionaries (LangGraph state)

A plain `dict` gives efficient, flexible key-based storage but no structural or type checking. LangGraph state is typically defined with a `TypedDict` instead, so the graph's shared state has a checkable shape:

```python
from typing import TypedDict
```

---

## 19. General Software Engineering Principles

A tangent captured while reading about computer-use agents, but generally applicable and worth keeping rather than dropping.

### 19.1 SOLID + friends

| Principle | Idea |
|---|---|
| SoC (Separation of Concerns) | Split system responsibilities into independent parts (UI, logic, DB); improves cohesion, reduces coupling |
| SRP (Single Responsibility) | A class/module should have one reason to change; increases cohesion, reduces ripple effects |
| LSP (Liskov Substitution) | Subclasses must be substitutable for their parent without breaking behavior; preserves polymorphism |
| OCP (Open/Closed) | Open for extension, closed for modification; prefer new abstractions over editing existing code |
| DIP (Dependency Inversion) | Depend on abstractions, not concrete implementations |
| DRY (Don't Repeat Yourself) | Avoid duplicated logic through abstraction/reuse |
| YAGNI (You Aren't Gonna Need It) | Don't build a feature until it's actually needed |
| KISS (Keep It Simple, Stupid) | Prefer the simplest solution over premature optimization |

### 19.2 Design patterns

| Pattern | Idea |
|---|---|
| Singleton | Ensures only one instance of an object exists globally, useful for shared resources (logger, config), but can increase coupling and violate SRP if overused |
| Factory | Centralizes object creation instead of direct instantiation, supports OCP by allowing new types without touching client code |
| Builder | Constructs a complex object step by step, improves readability and SoC by separating construction from representation |
| Facade | Provides a simple interface over a complex subsystem, improves encapsulation, reduces client-side complexity/coupling |
| Observer | One object automatically notifies its dependents on state change |
| Command | Encapsulates a request/action as an object, with `execute()` / `undo()` |

### 19.3 Anti-patterns

| Anti-pattern | What goes wrong |
|---|---|
| Spaghetti code | Tangled logic, unclear structure, high coupling, low cohesion; violates separation of concerns, hard to maintain/debug |
| Golden hammer | Overusing one familiar tool/pattern for every problem regardless of fit |
| Boat anchor | An unused component/framework kept "just in case," adding maintenance burden for no benefit |
| Dead code | Unreachable or unused code left in the system |
| God object/class | One class does everything, violates SRP, causes low cohesion/high coupling, hard to test or extend |
| Copy-and-paste programming | Duplicating code instead of abstracting/reusing it, invites regressions when one copy is fixed and the others aren't |

---

## 20. Adjacent Note: Spine-Leaf Network Architecture

A one-off infrastructure note from the Jio internship material, unrelated to the AI-agent content above, kept here rather than force-fit elsewhere.

Jio uses a **spine-leaf architecture** to manage 147 workflows cohesively:

- **Leaf layer**: access switches that aggregate traffic from servers and storage.
- **Spine layer**: high-speed switches interconnecting every leaf switch, guaranteeing any-to-any connectivity with minimal latency.

Every leaf-to-leaf path is exactly two hops, which prevents bottlenecks, and the topology scales out flexibly, unlike a vertical scale-up model. This suits data centers with heavy lateral (east-west) traffic. It's a deliberate departure from the traditional three-tier design (**access** switches → **aggregation** switches → **core** switches), which routes lateral traffic up and back down through a core rather than directly leaf-to-leaf.

---

## 21. Open Items & Where These Notes Leave Off

Carried over verbatim from the source notes so the gaps aren't lost in the merge:

- **Databricks course**: the original notes contain a timestamp marker ("12:55, need to continue from here once given access to the Databricks platform") between the conceptual *AI Agents Fundamentals* material and the hands-on *Fundamentals* walkthrough (§17). The hands-on material was in fact captured afterward, but the source document trails off immediately after the "Evaluating AI Agents" / MLflow-scorers note with a bare, unelaborated "SQL"; that final thread was never written up and there's no way to know what point it was meant to capture.
- **Designing Multi-Agent Systems**: an explicit self-reminder in the original Chapter 4 notes says: *"TBC: review from 4.2 onwards (especially the code), 4.6 completely skipped."* Concretely: Chapter 4's code samples (agent class, execution loop, tool calling, memory, middleware; see §9, §18) were captured at the bullet-point level but not re-verified against the book's actual code; **subsection 4.6 has no notes at all**. Chapter 5 (*Building Computer Use Agents*) has only a one-line definition (§10 intro is unrelated content that follows it) before the notes pivot to the general software-engineering tangent in §19, and the rest of Chapter 5 wasn't captured. Chapters 6–8 are absent entirely (no notes taken). Chapter 9 (*Multi-Agent Frameworks*) has only the "Intuitive Developer Experience with Layered Abstractions" subsection and its one code sample (§18.2), and the rest of the chapter, presumably a framework-by-framework comparison, wasn't captured.

Net effect: the concept-level material (§2–§16) is in good shape and internally consistent across all three sources; the primary follow-up is finishing the *Designing Multi-Agent Systems* read from §4.6 onward and re-running its code samples directly rather than trusting the bullet-note paraphrase.
