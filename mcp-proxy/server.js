const express = require("express");
const cors = require("cors");
const axios = require("axios");

const app = express();

app.use(cors());
app.use(express.json());

const JSON_SERVER_URL = "http://localhost:4000";
const GRAPHQL_URL = "http://localhost:3000";
const RDF4J_URL = "http://localhost:8080/rdf4j-server/repositories/grafexamen";
const OLLAMA_MODEL = "qwen2.5:0.5b";

app.get("/", (req, res) => {
  res.send("Erasmus NGO MCP Proxy is running");
});

app.get("/json/organisations/by-country/:country", async (req, res) => {
  const country = req.params.country;
  const response = await axios.get(
    `${JSON_SERVER_URL}/organisations?country=${country}`,
  );
  res.json(response.data);
});

app.post("/json/coordinators", async (req, res) => {
  const response = await axios.post(
    `${JSON_SERVER_URL}/coordinators`,
    req.body,
  );
  res.json(response.data);
});

app.post("/graphql/projects/by-topic", async (req, res) => {
  const topic = req.body.topic;
  const query = `
    query {
      allProjects(filter: { topic: "${topic}" }) {
        id
        title
        topic
        country
        startDate
      }
    }
  `;
  const response = await axios.post(GRAPHQL_URL, { query });
  res.json(response.data);
});

app.post("/graphql/participants", async (req, res) => {
  const mutation = `
    mutation {
      createParticipant(
        name: "${req.body.name}",
        country: "${req.body.country}",
        projectId: "${req.body.projectId}"
      ) {
        id
        name
        country
        projectId
      }
    }
  `;
  const response = await axios.post(GRAPHQL_URL, { query: mutation });
  res.json(response.data);
});

app.get("/rdf/projects/by-country/:country", async (req, res) => {
  const country = req.params.country;
  const sparql = `
    PREFIX schema: <https://schema.org/>

    SELECT ?organisation ?country ?project ?topic ?startDate ?location
    WHERE {
      ?org a schema:Organization ;
           schema:name ?organisation ;
           schema:addressCountry ?country .

      ?event a schema:Event ;
             schema:name ?project ;
             schema:about ?topic ;
             schema:startDate ?startDate ;
             schema:location ?location ;
             schema:organizer ?org .

      FILTER(str(?country) = "${country}")
    }
  `;
  const response = await axios.get(RDF4J_URL, {
    params: { query: sparql },
    headers: { Accept: "application/sparql-results+json" },
  });
  res.json(response.data);
});

app.post("/rdf/project", async (req, res) => {
  const { organisationId, projectName, topic, startDate, location } = req.body;
  const turtle = `
@prefix schema: <https://schema.org/> .
@prefix ex: <http://example.org/erasmus/> .
@prefix xsd: <http://www.w3.org/2001/XMLSchema#> .

ex:${projectName.replace(/\s+/g, "_")}
    a schema:Event ;
    schema:name "${projectName}" ;
    schema:about "${topic}" ;
    schema:startDate "${startDate}"^^xsd:date ;
    schema:location "${location}" ;
    schema:organizer ex:${organisationId} .
`;
  await axios.post(`${RDF4J_URL}/statements`, turtle, {
    headers: { "Content-Type": "text/turtle" },
  });
  res.json({ message: "Semantic project added successfully" });
});

app.post("/assistant", async (req, res) => {
  const userMessage = req.body.message;

  try {
    const llmResponse = await axios.post("http://localhost:11434/api/chat", {
      model: OLLAMA_MODEL,
      stream: false,
      messages: [
        {
          role: "system",
          content: `You are a tool selector for an Erasmus NGO semantic project.

Available tools:
readOrganisationsByCountry
readProjectsByTopic
readSemanticProjectsByCountry

Rules:
1. If the user mentions "rdf", "semantic", "schema.org", return readSemanticProjectsByCountry.
2. If the user asks about projects by topic, return readProjectsByTopic.
3. If the user asks about NGOs or organisations from a country, return readOrganisationsByCountry.

Valid topics for readProjectsByTopic (use EXACTLY one of these):
Sustainability, Digital Skills, Youth Participation, Environment, Social Inclusion, Entrepreneurship, Artificial Intelligence, Volunteering

Valid countries for readOrganisationsByCountry and readSemanticProjectsByCountry (use EXACTLY one of these):
Romania, Spain, Sweden, Germany, Italy, Poland, France, Netherlands

Also extract the relevant parameter from the message:
- For readOrganisationsByCountry and readSemanticProjectsByCountry: extract the country name.
- For readProjectsByTopic: extract the topic.
- If no parameter is found, use "Romania" for country and "Sustainability" for topic as defaults.

Respond ONLY with a valid JSON object, no explanation, no markdown, example:
{"tool": "readOrganisationsByCountry", "param": "Germany"}`,
        },
        { role: "user", content: userMessage },
      ],
    });

    let selectedTool = "unknown";
    let param = "Romania";

    try {
      const parsed = JSON.parse(llmResponse.data.message.content.trim());
      selectedTool = parsed.tool || "unknown";
      param = parsed.param || "Romania";
    } catch (e) {
      const raw = llmResponse.data.message.content.trim();
      console.log("JSON parse failed, falling back to string match:", raw);
      if (raw.includes("readSemanticProjectsByCountry"))
        selectedTool = "readSemanticProjectsByCountry";
      else if (raw.includes("readProjectsByTopic"))
        selectedTool = "readProjectsByTopic";
      else if (raw.includes("readOrganisationsByCountry"))
        selectedTool = "readOrganisationsByCountry";
    }

    console.log("Tool:", selectedTool, "| Param:", param);

    if (selectedTool === "readSemanticProjectsByCountry") {
      const sparql = `
PREFIX schema: <https://schema.org/>
SELECT ?organisation ?country ?project ?topic ?startDate ?location
WHERE {
  ?org a schema:Organization ;
       schema:name ?organisation ;
       schema:addressCountry ?country .
  ?event a schema:Event ;
         schema:name ?project ;
         schema:about ?topic ;
         schema:startDate ?startDate ;
         schema:location ?location ;
         schema:organizer ?org .
  FILTER(str(?country) = "${param}")
}`;
      const response = await axios.post(
        RDF4J_URL,
        new URLSearchParams({ query: sparql }),
        {
          headers: {
            "Content-Type": "application/x-www-form-urlencoded",
            Accept: "application/sparql-results+json",
          },
        },
      );
      const answer = await prepareFinalAnswer(
        userMessage,
        selectedTool,
        "RDF4J",
        response.data,
      );
      return res.json({
        selectedTool,
        source: "RDF4J",
        answer,
        data: response.data,
      });
    }

    if (selectedTool === "readProjectsByTopic") {
      const query = `
        query {
          allProjects(filter: { topic: "${param}" }) {
            id
            title
            topic
            country
            startDate
          }
        }`;
      const response = await axios.post(GRAPHQL_URL, { query });
      const answer = await prepareFinalAnswer(
        userMessage,
        selectedTool,
        "JSON GraphQL Server",
        response.data,
      );
      return res.json({
        selectedTool,
        source: "JSON GraphQL Server",
        answer,
        data: response.data,
      });
    }

    if (selectedTool === "readOrganisationsByCountry") {
      const response = await axios.get(
        `${JSON_SERVER_URL}/organisations?country=${param}`,
      );
      const answer = await prepareFinalAnswer(
        userMessage,
        selectedTool,
        "JSON Server",
        response.data,
      );
      return res.json({
        selectedTool,
        source: "JSON Server",
        answer,
        data: response.data,
      });
    }

    res.json({ selectedTool, answer: "The LLM did not select a valid tool." });
  } catch (error) {
    console.log("ASSISTANT ERROR:", error.response?.data || error.message);
    res.status(500).json({
      message: "Assistant route error",
      details: error.response?.data || error.message,
    });
  }
});

app.get("/json/organisation-coordinators", async (req, res) => {
  try {
    const organisationsResponse = await axios.get(
      `${JSON_SERVER_URL}/organisations`,
    );
    const coordinatorsResponse = await axios.get(
      `${JSON_SERVER_URL}/coordinators`,
    );
    const organisations = organisationsResponse.data;
    const coordinators = coordinatorsResponse.data;
    const result = coordinators.map((coordinator) => {
      const organisation = organisations.find(
        (org) => org.id === coordinator.organisationId,
      );
      return {
        organisationName: organisation ? organisation.name : "Unknown",
        country: organisation ? organisation.country : "",
        city: organisation ? organisation.city : "",
        coordinatorName: coordinator.name,
        role: coordinator.role,
        email: coordinator.email,
      };
    });
    res.json(result);
  } catch (error) {
    res.status(500).json({
      message: "Could not load organisation coordinators",
      details: error.message,
    });
  }
});

async function prepareFinalAnswer(userMessage, selectedTool, source, data) {
  const finalResponse = await axios.post("http://localhost:11434/api/chat", {
    model: OLLAMA_MODEL,
    stream: false,
    messages: [
      {
        role: "system",
        content: `
You prepare the final answer for the user.
Use natural language. Keep it short, maximum 2-4 sentences.
Summarize ONLY the records provided in the data.
Do not invent projects, organisations, dates, websites, countries, or locations.
If there are no results, say clearly that no matching records were found.
For RDF4J results, distinguish between organisation country and project location.
Mention the data source.
`,
      },
      {
        role: "user",
        content: JSON.stringify({
          originalRequest: userMessage,
          selectedTool,
          source,
          data,
        }),
      },
    ],
  });
  return finalResponse.data.message.content;
}
app.listen(5000, () => {
  console.log("MCP Proxy running on http://localhost:5000");
});
