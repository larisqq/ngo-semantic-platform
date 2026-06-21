const PROXY = "http://localhost:5000";
const JSON_SERVER = "http://localhost:4000";

window.addEventListener("DOMContentLoaded", loadOrganisations);

async function loadOrganisations() {
  const response = await fetch(`${JSON_SERVER}/organisations`);
  const organisations = await response.json();
  const coordSelect = document.getElementById("coordOrg");
  const projectSelect = document.getElementById("projectOrg");
  coordSelect.innerHTML = "";
  projectSelect.innerHTML = "";
  organisations.forEach((org) => {
    [coordSelect, projectSelect].forEach((sel) => {
      const option = document.createElement("option");
      option.value = org.id;
      option.textContent = `${org.name} (${org.country})`;
      sel.appendChild(option);
    });
  });
}

async function askAssistant() {
  const text = document.getElementById("userInput").value;
  const resultEl = document.getElementById("result");
  resultEl.innerHTML = "Thinking...";
  try {
    const response = await fetch(`${PROXY}/assistant`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ message: text }),
    });
    const data = await response.json();
    displayResult(data, resultEl);
  } catch (e) {
    resultEl.innerHTML = `Error: ${e.message}`;
  }
}

async function readOrganisationsByCountry() {
  const country = document.getElementById("filterCountry").value;
  const el = document.getElementById("resultOrgs");
  const response = await fetch(
    `${PROXY}/json/organisations/by-country/${encodeURIComponent(country)}`,
  );
  const data = await response.json();
  el.innerHTML = buildTable(data, ["name", "country", "city", "focusArea"]);
}

async function addCoordinator() {
  const coordinator = {
    organisationId: document.getElementById("coordOrg").value,
    name: document.getElementById("coordName").value,
    role: document.getElementById("coordRole").value,
    email: document.getElementById("coordEmail").value,
  };
  const response = await fetch(`${PROXY}/json/coordinators`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(coordinator),
  });
  const data = await response.json();
  document.getElementById("resultAddCoord").innerHTML =
    `Coordinator added: ${data.name} (${data.role})`;
}

async function readProjectsByTopic() {
  const topic = document.getElementById("filterTopic").value;
  const el = document.getElementById("resultProjects");
  const response = await fetch(`${PROXY}/graphql/projects/by-topic`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ topic }),
  });
  const data = await response.json();
  const rows = data.data?.allProjects || [];
  el.innerHTML = buildTable(rows, ["title", "topic", "country", "startDate"]);
}

async function addParticipant() {
  const body = {
    name: document.getElementById("partName").value,
    country: document.getElementById("partCountry").value,
    projectId: document.getElementById("partProjectId").value,
  };
  const response = await fetch(`${PROXY}/graphql/participants`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
  const data = await response.json();
  const part = data.data?.createParticipant;
  document.getElementById("resultAddPart").innerHTML = part
    ? `Participant added: ${part.name} from ${part.country}`
    : `Error: ${JSON.stringify(data)}`;
}

async function readSemanticProjects() {
  const country = document.getElementById("rdfCountry").value;
  const el = document.getElementById("resultSemantic");
  const response = await fetch(
    `${PROXY}/rdf/projects/by-country/${encodeURIComponent(country)}`,
  );
  const data = await response.json();
  const rows = (data.results?.bindings || []).map((item) => ({
    Organisation: item.organisation?.value,
    Country: item.country?.value,
    Project: item.project?.value,
    Topic: item.topic?.value,
    StartDate: item.startDate?.value,
    Location: item.location?.value,
  }));
  el.innerHTML = rows.length
    ? buildTable(rows, Object.keys(rows[0]))
    : "No results.";
}

async function addSemanticProject() {
  const body = {
    organisationId: document.getElementById("projectOrg").value,
    projectName: document.getElementById("projectName").value,
    topic: document.getElementById("projectTopic").value,
    startDate: document.getElementById("projectDate").value,
    location: document.getElementById("projectLocation").value,
  };
  const response = await fetch(`${PROXY}/rdf/project`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
  const data = await response.json();
  document.getElementById("resultAddProject").innerHTML = data.message;
}

async function loadOrganisationCoordinators() {
  const response = await fetch(`${PROXY}/json/organisation-coordinators`);
  const data = await response.json();

  const grouped = {};
  data.forEach((row) => {
    if (!grouped[row.organisationName]) {
      grouped[row.organisationName] = {
        country: row.country,
        city: row.city,
        coordinators: [],
      };
    }
    grouped[row.organisationName].coordinators.push(
      `${row.coordinatorName} (${row.role})`,
    );
  });

  let html = "<table border='1' cellpadding='6' cellspacing='0'>";
  html +=
    "<thead><tr><th>Organisation</th><th>Country</th><th>City</th><th>Coordinators</th></tr></thead>";
  html += "<tbody>";
  Object.entries(grouped).forEach(([orgName, info]) => {
    html += `<tr>
      <td>${orgName}</td>
      <td>${info.country}</td>
      <td>${info.city}</td>
      <td>${info.coordinators.join("<br>")}</td>
    </tr>`;
  });
  html += "</tbody></table>";

  document.getElementById("coordinatorsTable").innerHTML = html;
}

function buildTable(rows, keys) {
  if (!rows || !rows.length) return "No results.";
  let html = "<table border='1' cellpadding='6' cellspacing='0'>";
  html +=
    "<thead><tr>" + keys.map((k) => `<th>${k}</th>`).join("") + "</tr></thead>";
  html += "<tbody>";
  rows.forEach((row) => {
    html +=
      "<tr>" + keys.map((k) => `<td>${row[k] ?? ""}</td>`).join("") + "</tr>";
  });
  html += "</tbody></table>";
  return html;
}

function displayResult(data, el) {
  let rows = [];
  if (data.source === "JSON Server") {
    rows = (data.data || []).map((org) => ({
      Name: org.name,
      Country: org.country,
      City: org.city,
      Focus: org.focusArea,
    }));
  } else if (data.source === "JSON GraphQL Server") {
    rows = (data.data?.data?.allProjects || []).map((p) => ({
      Title: p.title,
      Topic: p.topic,
      Country: p.country,
      StartDate: p.startDate,
    }));
  } else if (data.source === "RDF4J") {
    rows = (data.data?.results?.bindings || []).map((item) => ({
      Organisation: item.organisation?.value,
      OrganisationCountry: item.country?.value,
      Project: item.project?.value,
      Topic: item.topic?.value,
      StartDate: item.startDate?.value,
      ProjectLocation: item.location?.value,
    }));
  }

  const answerHtml = data.answer
    ? `<p><strong>Assistant:</strong> ${data.answer}</p><hr>`
    : "";

  const tableHtml = rows.length
    ? `<details>
        <summary>View data (${rows.length} results)</summary>
        ${buildTable(rows, Object.keys(rows[0]))}
       </details>`
    : "<p>No structured results.</p>";

  el.innerHTML = answerHtml + tableHtml;
}
async function loadTopics() {
  const response = await fetch(`${PROXY}/graphql/projects/by-topic`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ topic: "" }),
  });
  const data = await response.json();
  const projects = data.data?.allProjects || [];
  const topics = [...new Set(projects.map((p) => p.topic))];
  const select = document.getElementById("filterTopic");
  select.innerHTML = "";
  topics.forEach((topic) => {
    const option = document.createElement("option");
    option.value = topic;
    option.textContent = topic;
    select.appendChild(option);
  });
}
