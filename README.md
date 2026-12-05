# IPWHOIS.net Blacklist Check

A GitHub Action that checks IP addresses against the [IPWHOIS.net blacklist](https://ipwhois.net/blacklist). It fails the job when one of them is listed.

Use it to make sure your mail server, VPN exit or new cloud server is not on the list before you deploy. You can also run it on a schedule as a daily check.

## Usage

```yaml
- uses: ipwhoisnet/blacklist-check-action@v1
  with:
    ips: |
      203.0.113.10
      mail.example.com
```

A daily check that opens nothing and only goes red when something is listed:

```yaml
name: Blacklist check
on:
  schedule:
    - cron: '17 6 * * *'
  workflow_dispatch:

jobs:
  check:
    runs-on: ubuntu-latest
    steps:
      - uses: ipwhoisnet/blacklist-check-action@v1
        with:
          ips: ${{ vars.SERVER_IPS }}
          api-key: ${{ secrets.IPWHOIS_KEY }}
```

To report without failing, and act on the result yourself:

```yaml
- id: bl
  uses: ipwhoisnet/blacklist-check-action@v1
  with:
    ips: 203.0.113.10 198.51.100.7
    fail-on-listed: false
- if: steps.bl.outputs.listed-count != '0'
  run: echo "Listed: ${{ steps.bl.outputs.listed }}"
```

## Inputs

| Input | Default | Meaning |
|---|---|---|
| `ips` | required | IP addresses or domains, separated by spaces, commas or new lines. At most 200 per run. |
| `fail-on-listed` | `true` | Fail the step when at least one address is listed. |
| `api-key` | empty | Optional API key. Keep it in a secret. |

## Outputs

| Output | Meaning |
|---|---|
| `listed` | Listed addresses, comma separated. Empty when none is. |
| `listed-count` | How many are listed. |
| `results` | JSON array with `query`, `ip`, `listed`, `isp`, `country`, `report_url` or `error` for each address. |

The job summary shows a table with every address and a link to its full report.

## Limits

Without a key the action can check 200 addresses a day from one runner IP. GitHub-hosted runners share IPs, so for regular use add a free key from [ipwhois.net/account/api](https://ipwhois.net/account/api) (1,000 a day).

Addresses that cannot be checked, for example a domain without an A record, are shown as a warning and do not fail the job.

## Delisting

If one of your addresses is listed, its report page on ipwhois.net explains why and how to ask for removal.

## License

MIT
