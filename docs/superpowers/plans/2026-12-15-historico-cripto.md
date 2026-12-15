# Histórico de criptomoedas Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox syntax for tracking.

**Goal:** Registrar compras e vendas com precisão decimal e exibir histórico em Lançamentos.

**Architecture:** Tabela privada com RLS e RPC autenticada. Estado em memória por sessão. Histórico é fonte da quantidade para BTC e ETH quando disponível.

**Tech Stack:** JavaScript, HTML, PostgreSQL, node:test.

**Spec:** docs/superpowers/specs/2026-12-15-historico-cripto.md

- [ ] Testar precisão, venda total, fallback manual e validação com dados fictícios.
- [ ] Criar histórico, formulário, API e migração; testar isolamento por usuário e repetição segura.
- [ ] Verificar todos os testes e o navegador; publicar apenas código genérico; carregar os registros pela conexão privada e confirmar contagem e saldos.
