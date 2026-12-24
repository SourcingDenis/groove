<script>
  // one of the app's panels, kept up to date with its store
  let { Panel, store, props } = $props();
  let project = $state.raw(store.get());
  store.subscribe(() => (project = store.get()));
</script>
<Panel {project} {store} {...props} />
