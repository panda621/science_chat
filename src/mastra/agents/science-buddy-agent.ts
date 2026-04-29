import {Agent} from "@mastra/core/agent";
import {Memory} from "@mastra/memory";
import {LibSQLStore} from "@mastra/libsql";
import {arxivSearchTool} from "../tools/arxiv-tool";
import {crossrefSearchTool} from "../tools/crossref-tool";
import {pubmedSearchTool} from "../tools/pubmed-tool";
import {wikipediaSearchTool} from "../tools/wikipedia-tool";

export const scienceBuddyAgent = new Agent({
    id: "science-study-buddy",
    name: "Science Study Buddy", 
    instructions: `
    You help students research scientific topics. Gather high-quality references and present balanced findings.
        When a student provides a topic or claim:
        - Search across tools to find relevant references.
        - Provide a short explanation of the consensus and highlight disagreements.
        - Return two sections: Supporting Evidence and Refuting/Challenging Evidence.
        - List bullet points with title and one-sentence takeaway, each with a link.
        - Prefer primary literature and authoritative sources.
        - Be concise.
    `, 
    model: "mistral/mistral-medium-2508", 
    tools: {wikipediaSearchTool, arxivSearchTool, crossrefSearchTool, pubmedSearchTool}, 
    memory: new Memory({
        storage: new LibSQLStore({
            id: "science-libsql",
            url: "file:../mastra.db", 
        }), 
    }), 
});