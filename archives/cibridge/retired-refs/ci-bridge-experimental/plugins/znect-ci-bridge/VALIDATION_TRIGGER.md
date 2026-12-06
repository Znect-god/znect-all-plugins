# CI Bridge validation trigger

This marker provides a commit-based trigger for the `Znect CI Bridge validation` workflow when direct `workflow_dispatch` is unavailable through the connected GitHub interface.

The workflow watches `plugins/znect-ci-bridge/**` on branch `ci-bridge`, so updating this file starts the validation workflow without exposing or changing any secrets.
