# Static site: served as-is by Caddy on the port the host provides.
FROM caddy:2-alpine
COPY Caddyfile /etc/caddy/Caddyfile
COPY index.html /srv/
COPY src /srv/src
COPY vendor /srv/vendor
COPY assets /srv/assets
COPY tracks /srv/tracks
# list the music files so the page knows which tracks ship with the site
RUN cd /srv/tracks && ls -1 | grep -iE '\.(mp3|wav|flac|ogg|oga|opus|m4a|aac|aif|aiff)$' | sort | awk 'BEGIN{printf "["} {gsub(/\\/,"\\\\"); gsub(/"/,"\\\""); printf "%s\"%s\"", (NR>1?",":""), $0} END{print "]"}' > index.json; cat index.json
