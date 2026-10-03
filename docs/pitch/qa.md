# Twelve hard judge questions

Answers distinguish the present model from proposed capabilities. Product and pilot scope come from [memory/product.md](../../memory/product.md); technical and data limits come from [memory/decisions.md](../../memory/decisions.md) and [memory/domain-grid.md](../../memory/domain-grid.md).

## 1. Isn't grid data confidential?

Some operational information needs controlled access. This demonstration uses public OpenStreetMap geography with synthetic connections and estimated ratings, as labelled in the project data notes. A CLP pilot would use authorised internal data in an approved environment. We would agree what can be exposed before any customer-facing release.

## 2. Your ratings are estimates, so why trust the numbers?

Use this version to inspect the workflow and compare modelled scenarios, not to approve a connection. Real operational use needs verified topology, ratings and demand profiles. The pilot would compare outputs against engineers' existing studies, record disagreements and establish where the screening model is reliable. Estimates remain visibly labelled. [Data provenance](../../memory/domain-grid.md).

## 3. CLP engineers already do this.

Yes. The proposed value is an earlier, repeatable way to compare sites, see the limiting equipment and prepare a useful engineering discussion. Engineers still own detailed studies and approval. We should earn adoption by demonstrating better screening throughput and clarity alongside their existing tools. That improvement is a pilot hypothesis, not an achieved result.

## 4. Where is the AI?

The present calculation is deterministic DC power flow with rule-based recommendations. Calling it trained AI would be inaccurate. Our proposed AI layer would translate requirements into scenarios and explain solver-checked results. We would test its added value against the deterministic workflow before relying on it. It cannot approve a connection or invent network ratings. [Technical decision](../../memory/decisions.md).

## 5. What does the pilot look like?

An internal comparison on CLP's pending Northern Metropolis requests, using approved data and engineer-reviewed reference studies. Agree acceptance criteria before starting. Measure shortlist preparation time, agreement on limiting elements and missed constraints; record disagreements and review failures. Keep outputs internal until engineers accept the model's scope. No pilot has been claimed as agreed. [Pilot proposal](../../memory/product.md).

## 6. How does this make CLP a lifestyle partner for households?

The first user is a business planning a connection. The household link is a later extension to the infrastructure people use, such as EV hubs and electrified buildings. We should demonstrate that value through those use cases rather than imply that a data-centre screening map is already a household service. [Route to scale](../../memory/product.md).

## 7. Who pays, and why would CLP buy it?

We propose CLP as the first customer through an internal planning licence and integration. Developers benefit from clearer options; CLP can prioritise viable connections and justified network investment. The permitted return is **8% of average net fixed assets**, subject to the agreement's adjustments, not a margin on each new unit of electricity. Buying intent and price still need validation. [Recorded source](../../memory/domain-grid.md); [CLP statement](https://www.clpgroup.com/content/dam/clp-group/channels/investor/document/3-3-financial-reports/2024/e_2024E113.pdf.coredownload.pdf).

## 8. Does a green map guarantee a connection, including after a failure?

No. It means the selected scenario passes the checks actually run on this model. The baseline DC model does not establish voltage, reactive-power, protection or full operational feasibility. N-1 analysis is separately assigned and must not be claimed until integrated and demonstrated. A utility-approved engineering study remains necessary. [Engine scope](../briefs/T-01-grid-engine.md); [task board](../TASKS.md).

## 9. Are your upgrade prices and delivery dates real quotations?

No. They are indicative engineering estimates taken from the engine brief and labelled as such. They make trade-offs readable during screening. Route access, equipment procurement, construction constraints and utility review still need project-specific assessment. We do not present the cheapest displayed option as a guaranteed deliverable project. [Cost assumptions](../briefs/T-01-grid-engine.md); [domain notes](../../memory/domain-grid.md).

## 10. What prevents the AI from suggesting something unsafe?

No AI output should change the model or be offered as approved engineering without validation. In the proposed assistant, require structured scenario inputs, explicit assumptions and a solver check; leave decisions with engineers. Even a solver pass only supports the checks included in that solver. The assistant and its evaluation are proposed, not completed safeguards. [Current engine boundary](../../memory/decisions.md).

## 11. What stops another team from copying this map?

A public-data map alone is not a durable advantage. The proposed longer-term value is validated integration with a utility's data, auditable comparisons with engineering studies and a workflow that engineers choose to use. Those assets must be earned through the pilot. We have not claimed exclusive data access or a defensible moat today. [Pilot strategy](../../memory/product.md).

## 12. Where do you focus, and what would make you stop?

Start with Northern Metropolis connection screening, not every grid-planning problem at once. Agree pilot thresholds before evaluation. If the model repeatedly misses binding constraints or fails to improve the screening workflow, narrow the use case or stop expanding it. Extend to other connections and customer self-service only after validation. [Focus and scale](../../memory/product.md).
