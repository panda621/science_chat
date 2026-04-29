import {createTool} from "@mastra/core/tools";
import {z} from "zod";

export const arxivSearchTool = createTool({
    id: "arxiv-search", 
    description: "Search arXiv for preprints related to a topic and return links with summaries", 
    inputSchema: z.object({
        topic: z.string().describe("Topic or query to search on arXiv (uses all: query)"), 
        limit: z.number().min(1).max(10).optional().default(5), 
    }), 

    outputSchema: z.object({
        references: z.array(
            z.object({
                title: z.string(), 
                snippet: z.string(), 
                url: z.string().url(), 
                source: z.literal("arxiv"),
            }), 
        ), 
    }), 

    execute: async (input) =>{
        const q = input.topic.trim();
        const limit = input.limit ?? 5;
        const url = `https://export.arxiv.org/api/query?search_query=all:${encodeURIComponent(q)}&start=0&max_results=${limit}`;

        // Retry with exponential backoff for rate limiting / transient errors
        const maxAttempts = 4;
        let attempt = 0;
        let res: Response | null = null;
        let lastErr: Error | null = null;

        while (attempt < maxAttempts) {
            try {
                res = await fetch(url, {
                    headers: {
                        "User-Agent": "mastra-science-buddy/1.0",
                        "Accept": "application/atom+xml,application/xml,text/xml,*/*;q=0.1",
                    },
                });

                if (res.ok) break;

                // For 429 and 5xx responses, retry with backoff
                if (res.status === 429 || (res.status >= 500 && res.status < 600)) {
                    const waitMs = Math.pow(2, attempt) * 500 + Math.floor(Math.random() * 200);
                    attempt += 1;
                    await new Promise((r) => setTimeout(r, waitMs));
                    continue;
                }

                // Non-retryable status
                throw new Error(`arXiv search failed with status ${res.status}`);
            } catch (err: any) {
                lastErr = err;
                // Network or other fetch error: retry
                attempt += 1;
                const waitMs = Math.pow(2, attempt) * 500 + Math.floor(Math.random() * 200);
                await new Promise((r) => setTimeout(r, waitMs));
            }
        }

        if (!res || !res.ok) {
            throw lastErr ?? new Error('arXiv search failed');
        }

        const xml = await res.text();
        const entries = parseArxivEntries(xml).slice(0, limit);
        return {references: entries};
    }, 
});

function parseArxivEntries(xml: string){
    const out: Array<{title: string; snippet: string; url: string; source: "arxiv"}> = [];
    const entryRegex = /<entry\b[^>]*>([\s\S]*?)<\/entry>/g;
    let match: RegExpExecArray | null;
    while ((match = entryRegex.exec(xml))){
        const entryXml = match[1];
        const title = decode(clean(tagContent(entryXml, "title")));
        const summary = decode(clean(tagContent(entryXml, "summary")));
        const idLink = clean(tagContent(entryXml, "id"));
        // Prefer <link rel="alternate" href="..."/>
        const linkMatch = entryXml.match(/<link[^>]*rel=["']alternate["'][^>]*href=["']([^"']+)["'][^>]*>/i);
        const url = (linkMatch?.[1] || idLink || "").trim();
        if(title && url){
            out.push({title, snippet: summary, url, source: "arxiv"});
        }
    }

    return out;
}

function tagContent(xml: string, tag: string) {
    const m = xml.match(new RegExp(`<${tag}[^>]*>([\\s\\S]*?)<\/${tag}>`, 'i'));
    return m ? m[1] : '';
}

function clean(s: string) {
    return s.replace(/\s+/g, ' ').trim();
}

function decode(s: string) {
    return s
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&apos;/g, "'")
    .replace(/&quot;/g, '"');
}