FROM pub.kiwitcms.eu/kiwitcms/kiwitcms@sha256:c65b96faa38edb84cd3947e85160dc0b11087f47227aff994703b5a2e459b413
LABEL org.opencontainers.image.title="N5.2 Kiwi TCMS"
# Detect both an unreachable database and an incomplete Kiwi schema upgrade.
HEALTHCHECK --interval=30s --timeout=12s --start-period=30s CMD ["python", "/Kiwi/manage.py", "migrate", "--check"]
