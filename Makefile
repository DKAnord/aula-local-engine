.PHONY: check build test typecheck

check:
	cd aula_local_engine && npm run check

build:
	cd aula_local_engine && npm run build

test:
	cd aula_local_engine && npm test

typecheck:
	cd aula_local_engine && npm run typecheck
