# Product

## Brief (hackathon)

- Event: HK AI Summit hackathon, BUILD ACROSS, 3 to 4 Oct 2026, HKUST Business School Central.
- Urbanization prompt: "How might AI help CLP become a trusted energy and lifestyle partner for future households and businesses?"
- Judged on: clear problem, purposeful AI, value proposition, pilot and route to scale, where to focus.
- Format: **90-second demo video**, then a **3-minute pitch battle** within the track. The judges watch the video, possibly muted, so burn captions in.

## Problem

Data-centre operators and developers in HK wait months to learn whether, where and how fast they can get grid power. CLP engineers assess each request by hand.

## Users and incentives

- **Customer** (data-centre operator, developer): an answer in seconds on where to build, how many MW are available now, and what upgrades are needed. Saves months and avoids a bad land purchase.
- **CLP:** faster, better-targeted connections. New load and network upgrades grow the asset base that earns its permitted return (Scheme of Control). Engineers spend their time on viable sites.

## Demo script (90 s)

1. Dark map of HK with the grid: plants, 400kV and 132kV substations, lines coloured by load.
2. Play a summer day. Lines go from green to amber at the evening peak.
3. Drop a 300 MW AI campus in the Northern Metropolis. Nearby elements turn red at the peak.
4. The panel shows the hosting capacity, the failing elements and their time window, and ranked fixes with HK$ and months.
5. Apply the fixes and the map turns green. A large before/after utilization chart closes the shot.

## Pilot and scale (pitch)

- Pilot: run it internally on CLP's pending Northern Metropolis connection requests.
- Then: all new connections over 1 MW, then a customer-facing self-serve tool.
- Later: EV hubs, electrified buildings, CLP's other networks.

## Data honesty (pitch line)

- **Public:** 400kV overhead routes (visible, traced in OSM), substation sites, plant capacities, peak demand, asset counts (CLP annual report: 257 primary substations).
- **Not public:** the underground 132kV and 11kV cables, ratings, real loads, switching. All of ours are estimates, labelled in the UI.
- **Judge question "isn't grid data confidential?"** "Yes. That's why we built it on public data only. The engine takes CLP's real network data in the same format, so the pilot is CLP plugging in its own data internally, and every estimate becomes exact."
- **HK Island and Lamma are HK Electric's area, not CLP's.** They're shown only as grey context, never simulated. Shenzhen (China Southern Grid) is the same.
