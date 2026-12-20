-- Migration: 0002_oauth_clients
-- Adds OAuth 2.1 client credentials support to the clients table.

ALTER TABLE clients
    ADD COLUMN client_secret_hash VARCHAR(255) DEFAULT NULL,
    ADD COLUMN redirect_uris JSON DEFAULT NULL;
