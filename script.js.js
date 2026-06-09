// fetch-internships.js
// A production-grade Node.js script designed to run daily (e.g., via GitHub Actions)
// It utilizes Gemini 3.1 Flash with Google Search Grounding to fetch active biotech/pharma internships 
// and writes them directly into a structured database format.

import fs from 'fs';
import path from 'path';

// Load API Key from environment variables (crucial for automated CI/CD runs)
const GEMINI_API_KEY = process.env.GEMINI_API_KEY || "";
const OUTPUT_FILE_PATH = path.resolve('./live-internships.json');

// We search for fresh listings in India, focusing on life sciences, CDMO, pharma, and healthcare
const SEARCH_QUERY = `
  Search the live web for active, real-time biotechnology, pharmaceutical, clinical trial, CDMO, and health-tech internships, apprenticeships, or student trainee postings in India published in the last 15-30 days. 
  Focus on actual job portals, company career pages (such as Biocon, Syngene, Dr. Reddy's, Cipla, serum institute, or public health bodies like icmr, iisc, nhm), and clinical research organizations.
  For each valid active listing, extract contact information, official application link, and basic logistics.
`;

// Define the precise schema required by the GAP-BioHub frontend application
const PROJECT_RESPONSE_SCHEMA = {
  type: "ARRAY",
  description: "A list of real-world retrieved biotech and pharma internships",
  items: {
    type: "OBJECT",
    properties: {
      id: { type: "STRING", description: "Unique string id, e.g., 'live-1', 'live-2'" },
      title: { type: "STRING", description: "Designation/Title of the internship" },
      host: { type: "STRING", description: "Company or Institution sponsoring the position" },
      location: { type: "STRING", description: "City and state, or Hybrid/Remote status" },
      track: { 
        type: "STRING", 
        description: "Must classify into: 'Biotech & Research', 'Health-Tech Startups', 'CDMO Operations', or 'Public Health Hubs'" 
      },
      duration: { type: "STRING", description: "Duration of apprenticeship, e.g., '12 Weeks', '6 Months'" },
      stipend: { type: "STRING", description: "Stipend detail (e.g. '₹20,000 / month') or 'Not Disclosed'" },
      difficulty: { type: "STRING", description: "Candidate Level, e.g., 'Beginner-Friendly', 'Intermediate', 'Advanced'" },
      description: { type: "STRING", description: "Comprehensive brief of roles, projects, and learning outcomes" },
      prerequisites: { type: "STRING", description: "Academic requirements, key skills, and tools" },
      mentor: { type: "STRING", description: "Assigned industry supervisor, or HR contact department" },
      gapMentor: { type: "STRING", description: "Assigned Regional GAP Sourcing Lead" },
      contact: { type: "STRING", description: "Actual application link, careers email, or registration contact details extracted from the web" }
    },
    required: ["id", "title", "host", "location", "track", "duration", "stipend", "difficulty", "description", "prerequisites", "contact"]
  }
};

async function fetchRealtimeInternships(retryCount = 0) {
  if (!GEMINI_API_KEY) {
    console.error("CRITICAL ERROR: GEMINI_API_KEY environment variable is not set.");
    process.exit(1);
  }

  const API_URL = `https://generativelanguage.googleapis.com/v1beta/models/gemini-3-flash-preview:generateContent?key=${GEMINI_API_KEY}`;

  const payload = {
    contents: [{ parts: [{ text: SEARCH_QUERY }] }],
    // Critical: Enable Google Search tool to browse the live web in real-time
    tools: [{ "google_search": {} }],
    generationConfig: {
      responseMimeType: "application/json",
      responseSchema: PROJECT_RESPONSE_SCHEMA
    },
    systemInstruction: {
      parts: [{
        text: `You are an elite research sourcing bot designed to crawl active, verified job announcements for the Global Apprenticeship Program. 
        Only aggregate actual, real listings. Do not generate placeholders, imaginary emails, or mock data. 
        If specific fields like 'mentor' are not specified in the original ad, assign a generic regional support title like 'HR Talent Acquisition Division' or 'Lead Sourcing Advisor'.`
      }]
    }
  };

  console.log("Initiating live-web crawl using Gemini Search Grounding...");

  try {
    const response = await fetch(API_URL, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload)
    });

    if (!response.ok) {
      if (response.status === 429 && retryCount < 4) {
        const backoffDelay = Math.pow(2, retryCount) * 2000;
        console.warn(`Rate limited (429). Retrying in ${backoffDelay}ms...`);
        await new Promise(resolve => setTimeout(resolve, backoffDelay));
        return fetchRealtimeInternships(retryCount + 1);
      }
      throw new Error(`Gemini API returned HTTP status: ${response.status}`);
    }

    const jsonResponse = await response.json();
    const extractedText = jsonResponse?.candidates?.[0]?.content?.parts?.[0]?.text;

    if (!extractedText) {
      throw new Error("API returned an empty content body.");
    }

    // Clean, parse, and validate retrieved array
    const parsedInternships = JSON.parse(extractedText);
    
    if (!Array.isArray(parsedInternships)) {
      throw new Error("Returned data structure does not match the expected array configuration.");
    }

    console.log(`Success! Extracted ${parsedInternships.length} active listings.`);
    
    // Write out output directly to disk
    fs.writeFileSync(OUTPUT_FILE_PATH, JSON.stringify(parsedInternships, null, 2), 'utf-8');
    console.log(`Sourcing complete. Live parameters saved successfully to: ${OUTPUT_FILE_PATH}`);

  } catch (error) {
    console.error("Execution failed during real-time sourcing sequence:", error.message);
    process.exit(1);
  }
}

// Start sequence
fetchRealtimeInternships();