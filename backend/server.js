const express = require('express');
const cors = require('cors');
const fs = require('fs');
const path = require('path');
const readline = require('readline');

const app = express();
const PORT = process.env.PORT || 3001;

// Enable CORS for frontend
app.use(cors());
app.use(express.json());

const USERNAMES_FILE = path.join(__dirname, '..', 'usernames.txt');

// Cache for letter positions to enable fast navigation
let letterPositions = null;

/**
 * Build a cache of line numbers where each letter starts
 * This allows O(1) lookup for alphabet navigation
 */
async function buildLetterPositions() {
  if (letterPositions) return letterPositions;

  letterPositions = {};
  const fileStream = fs.createReadStream(USERNAMES_FILE);
  const rl = readline.createInterface({
    input: fileStream,
    crlfDelay: Infinity
  });

  let lineNumber = 0;
  let currentLetter = null;

  for await (const line of rl) {
    if (line.trim()) {
      const firstChar = line.trim().charAt(0).toUpperCase();
      
      // Only store the first occurrence of each letter
      if (firstChar !== currentLetter && /[A-Z]/.test(firstChar)) {
        letterPositions[firstChar] = lineNumber;
        currentLetter = firstChar;
      }
    }
    lineNumber++;
  }

  return letterPositions;
}

/**
 * Get total line count efficiently
 */
async function getTotalCount() {
  return new Promise((resolve, reject) => {
    let count = 0;
    const fileStream = fs.createReadStream(USERNAMES_FILE);
    const rl = readline.createInterface({
      input: fileStream,
      crlfDelay: Infinity
    });

    rl.on('line', () => count++);
    rl.on('close', () => resolve(count));
    rl.on('error', reject);
  });
}

/**
 * Get usernames in a specific range (for pagination)
 */
async function getUsernamesInRange(startLine, endLine) {
  return new Promise((resolve, reject) => {
    const usernames = [];
    const fileStream = fs.createReadStream(USERNAMES_FILE);
    const rl = readline.createInterface({
      input: fileStream,
      crlfDelay: Infinity
    });

    let currentLine = 0;

    rl.on('line', (line) => {
      if (currentLine >= startLine && currentLine < endLine) {
        if (line.trim()) {
          usernames.push(line.trim());
        }
      }
      currentLine++;
      
      if (currentLine >= endLine) {
        rl.close();
      }
    });

    rl.on('close', () => resolve(usernames));
    rl.on('error', reject);
  });
}

// API Routes

/**
 * GET /api/count
 * Returns the total number of usernames
 */
app.get('/api/count', async (req, res) => {
  try {
    const count = await getTotalCount();
    res.json({ count });
  } catch (error) {
    res.status(500).json({ error: error.message });
  }
});

/**
 * GET /api/letter-positions
 * Returns the line numbers where each letter starts (for alphabet navigation)
 */
app.get('/api/letter-positions', async (req, res) => {
  try {
    const positions = await buildLetterPositions();
    res.json(positions);
  } catch (error) {
    res.status(500).json({ error: error.message });
  }
});

/**
 * GET /api/usernames
 * Query params:
 *   - page: page number (default: 0)
 *   - pageSize: items per page (default: 100)
 *   - startLine: optional starting line number (for direct navigation)
 */
app.get('/api/usernames', async (req, res) => {
  try {
    const page = parseInt(req.query.page) || 0;
    const pageSize = parseInt(req.query.pageSize) || 100;
    const startLine = req.query.startLine ? parseInt(req.query.startLine) : null;

    let actualStartLine;
    if (startLine !== null) {
      actualStartLine = startLine;
    } else {
      actualStartLine = page * pageSize;
    }

    const endLine = actualStartLine + pageSize;

    const usernames = await getUsernamesInRange(actualStartLine, endLine);
    
    res.json({
      usernames,
      startLine: actualStartLine,
      endLine: actualStartLine + usernames.length,
      hasMore: usernames.length === pageSize
    });
  } catch (error) {
    res.status(500).json({ error: error.message });
  }
});

// Initialize letter positions on startup
buildLetterPositions().catch(console.error);

app.listen(PORT, () => {
  console.log(`Server running on port ${PORT}`);
  console.log(`Serving usernames from: ${USERNAMES_FILE}`);
});
