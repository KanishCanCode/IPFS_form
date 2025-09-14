const express = require("express");
const bodyParser = require("body-parser");
const fs = require("fs");
const path = require("path");
const multer = require("multer");
const axios = require("axios");
const FormData = require("form-data");
require("dotenv").config();

const app = express();
const PORT = 3000;

// Middleware
app.use(bodyParser.json());
app.use(express.static(path.join(__dirname))); // serve static files from root directory

// Multer for file uploads
const upload = multer({ dest: "uploads/" });

// Serve the main HTML file
app.get("/", (req, res) => {
  res.sendFile(path.join(__dirname, "index.html"));
});

// Save project JSON data (append instead of overwrite)
app.post("/save", (req, res) => {
  const data = req.body;
  const filePath = path.join(__dirname, "projects.json");

  let projects = [];
  if (fs.existsSync(filePath)) {
    try {
      projects = JSON.parse(fs.readFileSync(filePath, 'utf8'));
    } catch (err) {
      console.error("Error reading projects.json:", err);
      projects = [];
    }
  }

  // Add timestamp
  data.timestamp = new Date().toISOString();
  projects.push(data);

  fs.writeFile(filePath, JSON.stringify(projects, null, 2), (err) => {
    if (err) {
      console.error("Error saving data:", err);
      return res.status(500).json({ message: "Error saving data" });
    }
    console.log("Project saved:", data.projectId);
    res.json({ message: "Project saved successfully!", file: "projects.json" });
  });
});

// Upload file to IPFS (Pinata)
app.post("/upload", upload.single("file"), async (req, res) => {
  try {
    if (!req.file) {
      return res.status(400).json({ message: "No file uploaded" });
    }

    console.log("Uploading file to IPFS:", req.file.originalname);

    // Create form data for Pinata
    const formData = new FormData();
    formData.append("file", fs.createReadStream(req.file.path));
    
    // Optional: Add metadata
    const metadata = JSON.stringify({
      name: req.file.originalname,
      keyvalues: {
        uploadedAt: new Date().toISOString()
      }
    });
    formData.append("pinataMetadata", metadata);

    const response = await axios.post(
      "https://api.pinata.cloud/pinning/pinFileToIPFS",
      formData,
      {
        headers: {
          ...formData.getHeaders(),
          Authorization: `Bearer ${process.env.PINATA_JWT}`,
        },
        maxContentLength: Infinity,
        maxBodyLength: Infinity,
      }
    );

    const ipfsHash = response.data.IpfsHash;
    const ipfsUrl = `https://gateway.pinata.cloud/ipfs/${ipfsHash}`;

    // Delete temp file
    fs.unlinkSync(req.file.path);

    console.log("File uploaded successfully:", ipfsUrl);
    res.json({ 
      url: ipfsUrl, 
      hash: ipfsHash,
      message: "File uploaded to IPFS successfully"
    });

  } catch (err) {
    console.error("IPFS upload error:", err.response?.data || err.message);
    
    // Clean up temp file on error
    if (req.file && fs.existsSync(req.file.path)) {
      fs.unlinkSync(req.file.path);
    }

    res.status(500).json({ 
      message: "IPFS upload failed", 
      error: err.response?.data?.error || err.message 
    });
  }
});

// Get all projects (optional endpoint for viewing data)
app.get("/projects", (req, res) => {
  const filePath = path.join(__dirname, "projects.json");
  
  if (!fs.existsSync(filePath)) {
    return res.json({ projects: [], count: 0 });
  }

  try {
    const projects = JSON.parse(fs.readFileSync(filePath, 'utf8'));
    res.json({ projects, count: projects.length });
  } catch (err) {
    console.error("Error reading projects:", err);
    res.status(500).json({ message: "Error reading projects data" });
  }
});

// Error handling middleware
app.use((error, req, res, next) => {
  if (error instanceof multer.MulterError) {
    if (error.code === 'LIMIT_FILE_SIZE') {
      return res.status(400).json({ message: 'File too large' });
    }
  }
  
  console.error("Server error:", error);
  res.status(500).json({ message: 'Something went wrong!' });
});

// Create uploads directory if it doesn't exist
const uploadsDir = path.join(__dirname, "uploads");
if (!fs.existsSync(uploadsDir)) {
  fs.mkdirSync(uploadsDir);
}

app.listen(PORT, () => {
  console.log(`Server running at http://localhost:${PORT}`);
  console.log("Make sure you have PINATA_JWT in your .env file");
});