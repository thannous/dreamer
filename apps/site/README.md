# Marketing site tooling

From the repository root, without installing the mobile application:

```sh
npm ci --prefix apps/site
npm run build --prefix apps/site
npm run check --prefix apps/site
```

This package covers generation and validation. Hosting, deployment and
optional browser audits remain separate operator decisions.
