import {createTool} from "@mastra/core/tools";
import {z} from "zod";

export const pubmedSearchTool = createTool({
    id: "pubmed-search", 
    description: "Search PubMed for biomedical literature on a topic and return links, titles and brief info", 
    inputSchema: z.object({
        topic: z.string().describe("Topic or query to search on PubMed"),
        limit: z.number().min(1).max(10).optional().default(5), 
    }), 

    outputSchema: z.object({
        references: z.array(
            z.object({
                title: z.string(), 
                snippet: z.string(), 
                url: z.string().url(), 
                source: z.literal("pubmed"), 
            }), 
        ), 
    }), 

    execute: async (input) => {
        const q = input.topic.trim();
        const limit = input.limit ?? 5;
        const searchUrl = `https://eutils.ncbi.nlm.nih.gov/entrez/eutils/esearch.fcgi?db=pubmed&term=${encodeURIComponent(q)}&retmax=${limit}&retmode=json`;
        const res = await fetch(searchUrl);
        if(!res.ok){
            throw new Error(`PubMed search failed with status ${res.status}`);
        }
        
        const search = (await res.json()) as {esearchresult?: {idlist?: string[]}};
        const ids = search.esearchresult?.idlist ?? [];
        if(ids.length === 0) return {references: []};
        
        // Summaries Section
        const sumUrl = `https://eutils.ncbi.nlm.nih.gov/entrez/eutils/esummary.fcgi?db=pubmed&id=${ids.join(',')}&retmode=json`;
        const sres = await fetch(sumUrl);
        if (!sres.ok) {
        throw new Error(`PubMed summary failed with status ${sres.status}`);
        }
        const summary = (await sres.json()) as any;
        const result = summary.result || {};
        const uids: string[] = Array.isArray(result.uids) ? result.uids : ids;

        // References Section
        const refs = uids.flatMap((uid) => {
            const item = result[uid];
            if (!item) return [] as never[];
            const title: string = String(item.title || '').trim();
            const meta: string = [item.source, item.elocationid, item.pubdate].filter(Boolean).join(' • ');
            const url = `https://pubmed.ncbi.nlm.nih.gov/${uid}/`;
            if (!title) return [] as never[];
            return [
                {
                title,
                snippet: meta,
                url,
                source: 'pubmed' as const,
                },
            ];
        });

        return { references: refs };
    }
})