import {createTool} from "@mastra/core/tools";
import {z} from "zod";

type WikiSearchResponse = {
    query?: {
        search?: Array<{
            title: string;
            snippet: string;
            pageid: number;
        }>;
    };
};

export const wikipediaSearchTool = createTool({
    id: "wikipedia-search", 
    description: "Search Wikipedia for a topic and return top reference links and snippets", 
    inputSchema: z.object({
        topic: z.string().describe("Topic or query to search on Wikipedia"), 
        limit: z.number().min(1).max(10).optional().default(5), 
    }), 

    outputSchema: z.object({
        references: z.array(
            z.object({
                title: z.string(), 
                snippet: z.string(), 
                url: z.string().url(), 
                source: z.literal("wikipedia"), 
            }), 
        ), 
    }), 

    execute: async (input) => {
        const q = input.topic.trim();
        const limit = input.limit ?? 5;
        const url = `https://en.wikipedia.org/w/api.php?action=query&list=search&srsearch=${encodeURIComponent(q)}&srlimit=${limit}&format=json&origin=*`;

        // Retry with exponential backoff for rate limiting / transient errors
        const maxAttempts = 4;
        let attempt = 0;
        let res: Response | null = null;
        let lastErr: Error | null = null;

        while (attempt < maxAttempts) {
            try {
                res = await fetch(url, { headers: { "User-Agent": "mastra-science-buddy/1.0", "Accept": "application/json" } });

                if (res.ok) break;

                if (res.status === 429 || (res.status >= 500 && res.status < 600)) {
                    const waitMs = Math.pow(2, attempt) * 500 + Math.floor(Math.random() * 200);
                    attempt += 1;
                    await new Promise((r) => setTimeout(r, waitMs));
                    continue;
                }

                throw new Error(`Wikipedia search failed with status ${res.status}`);
            } catch (err: any) {
                lastErr = err;
                attempt += 1;
                const waitMs = Math.pow(2, attempt) * 500 + Math.floor(Math.random() * 200);
                await new Promise((r) => setTimeout(r, waitMs));
            }
        }

        if (!res || !res.ok) {
            throw lastErr ?? new Error('Wikipedia search failed');
        }

        const data = (await res.json()) as WikiSearchResponse;

        const refs = (data.query?.search ?? []).map((item) => ({
            title: item.title,
            snippet: item.snippet
                .replace(/<\/?span.*?>/g, '')
                .replace(/&quot;/g, '"')
                .replace(/&amp;/g, '&')
                .replace(/&lt;/g, '<')
                .replace(/&gt;/g, '>'),
            url: `https://en.wikipedia.org/wiki/${encodeURIComponent(item.title.replace(/ /g, '_'))}`,
            source: 'wikipedia' as const,
        }));
        return { references: refs };
    }
})