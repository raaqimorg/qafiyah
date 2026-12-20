# {NAME} MCP server

> {NAME} is a catalog of Arabic poetry, from the pre-Islamic era to the present, to read and search. This is its MCP server, for AI assistants.

{NAME} is one of the largest Arabic poetry catalogs on the web: more than 330,000 poems by more than 17,000 poets, over 5.5 million verses, across 12 eras from the pre-Islamic period to today. Connect this server and your assistant can search the catalog in Arabic, read whole poems, and quote verses exactly, with the {SITE} link of every poem and poet it cites.

Endpoint: {MCP_URL}

## Connect

- Transport: Streamable HTTP, at the endpoint above. No sign-in and no API key.
- Claude, ChatGPT, Cursor, and other MCP clients: add the endpoint as a custom connector or remote MCP server.
- Claude Code: `claude mcp add --transport http qafiyah {MCP_URL}`

## Tools

All nine tools are read-only and call the {NAME} API.

- `search`: find poems and poets by words, a verse, a title, or a poet's name. The search ignores diacritics and hamza forms and handles attached particles.
- `list_poems`: poems by poet, era, meter, rhyme, theme, or collection.
- `get_poem`: one poem with all its verses, its poet, era, meter, rhyme, and theme.
- `get_random_poem`: a random poem.
- `list_poets`, `get_poet`: poets and one poet's details.
- `list_terms`: the eras, meters, rhymes, themes, poem types, and collections.
- `list_feelings`, `list_feeling_verses`: the Feelings Wheel, and the classical verses that express each feeling.

## Limits

Calls are counted for each client IP address. For heavy use, use the API with a free key.

## Links

- [Website]({SITE})
- [API llms.txt]({API}/llms.txt)
- [Developers]({SITE}/developers)
