.PHONY: demarrer verifier migrer images installer

demarrer:
	docker compose up --build
verifier:
	docker compose run --rm --build verif
migrer:
	docker compose run --rm api migrer
images:
	docker build --target prod -t konfirm-api -f apps/api/Dockerfile .
	docker build --target prod -t konfirm-worker -f apps/workers/Dockerfile .
	docker build --target prod -t konfirm-web --build-arg VITE_API_URL --build-arg VITE_SUPABASE_URL \
		--build-arg VITE_SUPABASE_CLE_PUBLIQUE --build-arg VITE_SENTRY_DSN apps/web
installer:
	git config core.hooksPath .githooks
