import {createTool} from "@mastra/core/tools";
import {z} from "zod";

type CrossrefItem = {
    title?: string[];
    URL?: string;
    abstract?: string;
};

type CrossrefResponse = {
    message?: {
        items?: CrossrefItem[];
    };
}

export const crossrefSearchTool = createTool({
    id: "crossref-search", 
    description: "Search Crossref for scholarly works on a topic and return links and abstracts", 
    inputSchema: z.object({
        topic: z.string().describe("Topic or query to search on Crossref"), 
        limit: z.number().min(1).max(10).optional().default(5), 
    }), 

    outputSchema: z.object({
        references: z.array(
            z.object({
                title: z.string(), 
                snippet: z.string(), 
                url: z.string().url(), 
                source: z.literal("crossref"), 
            }), 
        ), 
    }), 

    execute: async (input) => {
        const q = input.topic.trim();
        const limit = input.limit ?? 5;
        const url = `https://api.crossref.org/works?query=${encodeURIComponent(q)}&rows=${limit}&select=title,URL,abstract&sort=score&order=desc`;

        // Retry with exponential backoff for rate limiting / transient errors
        const maxAttempts = 4;
        let attempt = 0;
        let res: Response | null = null;
        let lastErr: Error | null = null;

        while (attempt < maxAttempts) {
            try {
                res = await fetch(url, {headers: {"User-Agent": "mastra-science-buddy/1.0", "Accept": "application/json"}});

                if (res.ok) break;

                if (res.status === 429 || (res.status >= 500 && res.status < 600)) {
                    const waitMs = Math.pow(2, attempt) * 500 + Math.floor(Math.random() * 200);
                    attempt += 1;
                    await new Promise((r) => setTimeout(r, waitMs));
                    continue;
                }

                throw new Error(`Crossref search failed with status ${res.status}`);
            } catch (err: any) {
                lastErr = err;
                attempt += 1;
                const waitMs = Math.pow(2, attempt) * 500 + Math.floor(Math.random() * 200);
                await new Promise((r) => setTimeout(r, waitMs));
            }
        }

        if (!res || !res.ok) {
            throw lastErr ?? new Error('Crossref search failed');
        }

        const data = (await res.json()) as CrossrefResponse;
        const refs = (data.message?.items ?? []).flatMap((it) => {
            const title = it.title?.[0] ?? "";
            const url = it.URL ?? "";
            if(!title || !url) return [] as never[];
            const snippet = cleanAbstract(it.abstract ?? "");
            return [
                {
                    title: title.trim(), 
                    snippet, 
                    url, 
                    source: "crossref" as const, 
                }, 
            ];
        });

        return {references: refs};
    }, 
})

function cleanAbstract(ab: string){
    if(!ab) return "";
    // Remove JATS tag and general HTML
    return ab
        .replace(/<jats:[^>]+>/gi, ' ')
        .replace(/<\/?jats:[^>]*>/gi, ' ')
        .replace(/<[^>]+>/g, ' ')
        .replace(/&amp;/g, '&')
        .replace(/&lt;/g, '<')
        .replace(/&gt;/g, '>')
        .replace(/&quot;/g, '"')
        .replace(/&apos;/g, "'")
        .replace(/\s+/g, ' ')
        .trim();
}