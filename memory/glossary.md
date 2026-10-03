# Glossary

- **MW / MVA:** power. The model treats them as equal (power factor 1).
- **Step:** one half-hour of the simulated day; 48 steps, step 0 = 00:00. See `STEPS_PER_DAY` in `src/types/grid.ts`.
- **Utilization:** load ÷ rating. ≥ 0.8 is a warning (amber), > 1.0 is an overload (red).
- **Hosting capacity:** the largest new load a substation can take with no element pushed past its rating at any step of the day.
- **DC power flow:** linearised power flow. Line flows come from voltage angles, solving `B'θ = P`. It ignores reactive power and losses. Standard for screening studies.
- **Slack bus:** the reference bus (angle 0) that balances the system. Here, the largest in-service plant.
- **N-1:** checking that the grid survives any single line or substation outage (`Scenario.outages`).
- **400kV / 132kV:** transmission voltages. 400kV is the backbone. 132kV is the sub-transmission feeding district substations.
- **EHV:** extra-high voltage (400kV here).
- **Scheme of Control (SoC):** CLP's regulatory agreement with the HK government. See `domain-grid.md`.
- **Northern Metropolis:** HK's new development area near the Shenzhen border (San Tin, Sandy Ridge, Kwu Tung). It's where new data centres are going.
