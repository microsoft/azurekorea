export const tagKey = value => String(value).trim().replace(/\s+/g, ' ').toLowerCase();

const productRules = [
  ['GitHub Copilot', /github\s+(?:copilot|cpilot)|copilot cli|github enterprise server/i],
  ['GitHub Advanced Security', /\bghas\b|github advanced security|code scanning|secret protection/i],
  ['GitHub Actions', /github actions|self-hosted runner/i],
  ['GitHub Codespaces', /github codespaces|dev container/i],
  ['Microsoft 365 Copilot', /microsoft 365 copilot|m365 copilot/i],
  ['Copilot Studio', /copilot studio/i],
  ['Power Platform', /power platform/i],
  ['Microsoft Fabric', /microsoft fabric/i],
  ['Microsoft Foundry', /(?:azure ai|microsoft) foundry|foundry model|^foundry$/i],
  ['Azure OpenAI', /azure\s*openai|^openai$/i],
  ['Azure AI Search', /azure (?:ai )?search/i],
  ['Azure AI Services', /azure (?:document intelligence|ai language|ai content safety)/i],
  ['Microsoft Agent Framework', /microsoft agent framework|autogen|semantic kernel/i],
  ['Azure Kubernetes Service', /\baks\b|azure kubernetes service|argo cd/i],
  ['Azure App Service', /(?:azure )?app services?|azure web app|streamlit/i],
  ['Azure Container Apps', /(?:azure )?container apps?\b/i],
  ['Azure API Management', /\bapim\b|api management/i],
  ['Azure VMware Solution', /\bavs\b|vmware/i],
  ['Azure Virtual Machines', /azure virtual machines?|^virtual machines?$|azure disk|confidential vm|capacity reservation|azure hpc/i],
  ['Azure Networking', /azure network|azure global network|azure virtual network|private link|expressroute|\bvwan\b|virtualwan|^vpn$|^ipv6$/i],
  ['Azure Application Gateway / WAF', /\bwaf\b|application gateway|front door/i],
  ['Azure Storage', /azure (?:blob |storage)|azurite/i],
  ['Azure Databricks', /azure data\s*bricks/i],
  ['Azure Data Factory', /azure data factory/i],
  ['Azure Databases', /azure (?:sql|db|database)|postgresql|mysql/i],
  ['Azure Functions', /azure functions|azure serverless/i],
  ['Azure Monitor', /azure monitor|application insights?|managed grafana|opentelemetry/i],
  ['Microsoft Dev Box', /(?:microsoft )?dev box/i],
  ['Azure Cost Management', /azure cost|finops|cost saving/i],
  ['Microsoft Entra', /entra id/i],
];

export function productsFor(post) {
  const explicit = [post.products ?? post.product ?? []].flat().map(String).map(value => value.trim()).filter(Boolean);
  if (explicit.length) return [...new Set(explicit)];
  const terms = [...(post.tags ?? []), post.title ?? ''];
  const products = productRules.filter(([, pattern]) => terms.some(term => pattern.test(term))).map(([name]) => name);
  if (!products.length && terms.some(term => /azure/i.test(term))) products.push('Azure');
  return products;
}

const productGroups = [
  ['AI·에이전트', ['Microsoft Foundry', 'Azure OpenAI', 'Azure AI Search', 'Azure AI Services', 'Microsoft Agent Framework']],
  ['개발자 도구', ['GitHub Copilot', 'GitHub Actions', 'GitHub Codespaces', 'Microsoft Dev Box']],
  ['업무·로우코드', ['Microsoft 365 Copilot', 'Copilot Studio', 'Power Platform']],
  ['컴퓨팅·컨테이너', ['Azure Kubernetes Service', 'Azure App Service', 'Azure Container Apps', 'Azure VMware Solution', 'Azure Virtual Machines', 'Azure Functions']],
  ['데이터·분석', ['Microsoft Fabric', 'Azure Storage', 'Azure Databricks', 'Azure Data Factory', 'Azure Databases']],
  ['네트워크', ['Azure Networking', 'Azure Application Gateway / WAF', 'Azure API Management']],
  ['보안·ID', ['GitHub Advanced Security', 'Microsoft Entra']],
  ['운영·관리', ['Azure Monitor', 'Azure Cost Management']],
];

export function groupsFor(post) {
  const groups = productGroups.filter(([, products]) => post.products.some(product => products.includes(product))).map(([name]) => name);
  return groups.length ? groups : ['기타'];
}

export function groupFacets(posts) {
  return [...productGroups.map(([value]) => value), '기타'].map(value =>
    ({ value, count: posts.filter(post => groupsFor(post).includes(value)).length })).filter(group => group.count);
}

export function productFacets(posts, group = '') {
  const products = facets(filterPosts(posts, { group }), 'products');
  if (!group) return products;
  const members = productGroups.find(([name]) => name === group)?.[1];
  return products.filter(({ value }) => members ? members.includes(value) :
    group === '기타' && !productGroups.some(([, items]) => items.includes(value)));
}

export function filterPosts(posts, { group = '', product = '', tag = '' } = {}) {
  return posts.filter(post => (!group || groupsFor(post).includes(group)) && (!product || post.products.includes(product)) &&
    (!tag || post.tags.some(value => tagKey(value) === tagKey(tag))));
}

export function facets(posts, field) {
  const groups = new Map();
  for (const post of posts) {
    for (const value of new Set(post[field].map(value => value.trim()).filter(Boolean))) {
      const key = tagKey(value);
      const group = groups.get(key) ?? { value, count: 0 };
      group.count++;
      groups.set(key, group);
    }
  }
  return [...groups.values()].sort((first, second) => first.value.localeCompare(second.value, 'ko'));
}

export function tagSuggestions(posts) {
  return facets(posts, 'tags').filter(({ value }) => !['solution', 'trend', 'update', 'updates'].includes(tagKey(value)))
    .sort((first, second) => second.count - first.count || first.value.localeCompare(second.value, 'ko'));
}