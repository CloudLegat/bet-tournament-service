#!/bin/sh
set -eu
umask 077

config=/tmp/tournament-alertmanager.yml
cat > "$config" <<'YAML'
route:
  receiver: support
  group_by: [alertname, team]
  group_wait: 15s
  group_interval: 5m
  repeat_interval: 2h
  routes:
    - receiver: dev
      matchers: ['team="dev"']
    - receiver: prizes
      matchers: ['team="prizes"']
receivers:
YAML

add_receiver() {
  name=$1
  url=$2
  channel=$3
  printf '  - name: %s\n' "$name" >> "$config"
  if [ -z "$url" ]; then
    return
  fi

  printf '%s' "$url" > "/tmp/tournament-slack-$name"
  cat >> "$config" <<YAML
    slack_configs:
      - api_url_file: /tmp/tournament-slack-$name
        channel: '#$channel'
        send_resolved: true
        title: '{{ .CommonLabels.severity }} · {{ .CommonLabels.team }} · {{ .CommonLabels.alertname }}'
        text: '{{ range .Alerts }}{{ .Annotations.summary }} {{ .Annotations.description }}{{ "\n" }}{{ end }}'
YAML
}

add_receiver support "${ALERTMANAGER_SLACK_WEBHOOK_URL:-}" tournament-support
add_receiver dev "${ALERTMANAGER_DEV_SLACK_WEBHOOK_URL:-}" tournament-on-call
add_receiver prizes "${ALERTMANAGER_PRIZES_SLACK_WEBHOOK_URL:-}" tournament-prizes

exec /bin/alertmanager --config.file="$config" --storage.path=/alertmanager
