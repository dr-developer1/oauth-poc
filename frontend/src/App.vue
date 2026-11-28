<script setup lang="ts">
import { onMounted, ref } from 'vue'

const user = ref<{ name: string; sub: string }>()
const status = ref<'loading' | 'signed-out' | 'error'>('loading')

onMounted(async () => {
  try {
    // The browser sends only its app session cookie to this same-origin endpoint.
    const response = await fetch('/api/me')
    if (response.status === 401) {
      status.value = 'signed-out'
    } else if (response.ok) {
      user.value = await response.json()
    } else {
      status.value = 'error'
    }
  } catch {
    status.value = 'error'
  }
})

function connect() {
  // This is a full navigation so the browser follows the redirect to Keycloak.
  window.location.assign('/auth/login')
}
</script>

<template>
  <main>
    <template v-if="user">
      <h1>Hello, {{ user.name }}</h1>
      <p>Subject: {{ user.sub }}</p>
    </template>
    <button v-else-if="status === 'signed-out'" type="button" @click="connect">Connect</button>
    <p v-else-if="status === 'error'">Could not load your session. Reload to try again.</p>
    <p v-else>Checking session…</p>
  </main>
</template>
