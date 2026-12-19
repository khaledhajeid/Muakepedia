// Any setup scripts you might need go here

// Load .env files
import 'dotenv/config'

// Saves don't reach the search index in tests unless a test switches the sync on (search.int).
process.env.SEARCH_SYNC = 'off'
