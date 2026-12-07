FROM node:20-alpine AS build
WORKDIR /srv/app
COPY package*.json ./
RUN npm install
COPY tsconfig.json ./
COPY src ./src
RUN npm run build

FROM node:20-alpine
ENV NODE_ENV=production
WORKDIR /srv/app
COPY package*.json ./
RUN npm install --omit=dev
COPY --from=build /srv/app/dist ./dist
EXPOSE 3000
CMD ["npm", "start"]
