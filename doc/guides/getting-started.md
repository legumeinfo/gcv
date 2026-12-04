GCV exposes its search, analysis, and figure tools through WebMCP, the Web Model Context Protocol. A language model connected to a compatible browser agent can use the same open view you see.

1. Open GCV in a browser with WebMCP support and connect the agent to that tab.
2. Ask the agent to call `describe_gcv`. It returns the sources and default parameters for this installation, along with the available tools and analysis recipes.
3. Ask a question about a gene or region. The agent can resolve it with `search_genes_and_regions` and open its neighborhood with `show_gene_contexts`. You can also start from a shared GCV gene-view URL.

If the agent cannot discover `describe_gcv`, check that it is connected to the GCV tab and that its browser integration exposes WebMCP. The repository’s [browser evaluation setup](https://github.com/legumeinfo/gcv/tree/figures/evals/webmcp) uses Chrome with `--enable-features=WebMCP,WebMCPTesting` and the Claude CLI to run example sessions.

### Try a comparison

> Find Glyma.15G255600. Tell me which sources returned it, open its LIS neighborhood if available, and show me one region with conserved gene order. Highlight the matching genes and share the resulting URL.

Ask the agent to check `get_view_status` before interpreting results. A failed search or an incompatible family base leaves that source untested. If two sources return one annotated locus, check which records support the comparison before counting copies. For a weak match, compare a wider neighborhood and inspect how many distinct families support the alignment.

For a figure, ask the agent to identify the cluster, make the figure, and read its manifest to confirm the tracks, labels, and family colors. It can then save an SVG or PNG and return the shareable view URL.
