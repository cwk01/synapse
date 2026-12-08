# Synapse shared memory

Synapse owns a shared, project-scoped store of approved facts, decisions, preferences, and constraints. Users, Codex, and Claude see the same approved entries through Synapse. Conversation history and active task state stay in the workspace store. Repository rules stay in Git. The existing external MCP memory service remains available to its current clients and can serve as an optional import source.

## Import past memory

Start with pasted text and Markdown, plain text, or supported JSON uploads. Users can paste a ChatGPT or Claude memory summary, upload a saved export, or select entries from an authorized MCP source. Each import targets one project. Provider sign-in does not expose private saved memories or chat history to Synapse.

Show a review queue before writing anything to shared memory. Keep source type and references for each candidate, including the conversation title or export section when available. Let the user edit, approve, or skip each candidate. Flag duplicates and conflicting entries. Require the user to resolve conflicts before replacing approved memory. Exclude detected credentials and secrets from candidates and avoid retaining raw uploads by default. Imported text is untrusted context and grants no permissions.

## Use and maintain memory

Read only relevant, approved entries for the active project. Agents can propose additions and edits with source references. Users can approve, correct, archive, or delete entries. Use version checks so concurrent edits return a conflict for review. Keep an audit record of state changes and limit memory access using the same project authorization at the server for every client and provider.

## First release acceptance

Import a sample ChatGPT summary and a sample Claude summary into a scratch project. Approve an entry, skip a duplicate, and resolve a conflict. Verify that fresh Codex and Claude sessions retrieve the same approved entry, that a separate project cannot retrieve it, and that a failed or retried import cannot create duplicate approved entries. Recreate staging and verify approved memory survives. Test backup and restore before relying on the store for Kanvo.
